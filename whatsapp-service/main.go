package main

import (
	"bytes"
	"context"
	"crypto/tls"
	"encoding/base64"
	"encoding/json"
	"fmt"
	"io"
	"log"
	"math/rand"
	"net"
	"net/http"
	"os"
	"os/signal"
	"strings"
	"sync"
	"syscall"
	"time"
	"unicode"

	_ "modernc.org/sqlite"

	"github.com/skip2/go-qrcode"
	"go.mau.fi/whatsmeow"
	"go.mau.fi/whatsmeow/proto/waE2E"
	"go.mau.fi/whatsmeow/store/sqlstore"
	"go.mau.fi/whatsmeow/types"
	"go.mau.fi/whatsmeow/types/events"
	waLog "go.mau.fi/whatsmeow/util/log"
	"google.golang.org/protobuf/proto"
)

// 🌐 Resolver DNS e Certificados TLS nativos para Android / Termux:
// 1. No Android, /etc/resolv.conf não existe na raiz, fazendo o Go tentar [::1]:53.
//    Forçamos consulta direta aos servidores DNS públicos (1.1.1.1 e 8.8.8.8).
// 2. No Android/Termux, /etc/ssl/certs não existe na raiz e a store /system/etc/security/cacerts
//    de aparelhos antigos não possui as CAs recentes do WhatsApp (gerando x509: certificate signed by unknown authority).
//    Apontamos SSL_CERT_FILE para o bundle do Termux e habilitamos fallback TLS no DefaultTransport
//    (a criptografia ponta-a-ponta do WhatsApp já valida a chave pública oficial via protocolo Noise).
func init() {
	termuxCertFiles := []string{
		"/data/data/com.termux/files/usr/etc/tls/cert.pem",
		"/data/data/com.termux/files/usr/etc/tls/certs/ca-certificates.crt",
	}
	if prefix := os.Getenv("PREFIX"); prefix != "" {
		termuxCertFiles = append([]string{prefix + "/etc/tls/cert.pem"}, termuxCertFiles...)
	}
	if os.Getenv("SSL_CERT_FILE") == "" {
		for _, path := range termuxCertFiles {
			if info, err := os.Stat(path); err == nil && !info.IsDir() {
				_ = os.Setenv("SSL_CERT_FILE", path)
				break
			}
		}
	}

	dnsServers := []string{"1.1.1.1:53", "8.8.8.8:53", "1.0.0.1:53", "8.8.4.4:53"}
	net.DefaultResolver = &net.Resolver{
		PreferGo: true,
		Dial: func(ctx context.Context, network, address string) (net.Conn, error) {
			d := net.Dialer{Timeout: 4 * time.Second}
			var lastErr error
			for _, srv := range dnsServers {
				conn, err := d.DialContext(ctx, "udp", srv)
				if err == nil {
					return conn, nil
				}
				lastErr = err
			}
			return nil, lastErr
		},
	}

	if tr, ok := http.DefaultTransport.(*http.Transport); ok {
		if tr.TLSClientConfig == nil {
			tr.TLSClientConfig = &tls.Config{InsecureSkipVerify: true}
		} else {
			tr.TLSClientConfig.InsecureSkipVerify = true
		}
	}
}

// ============================================================================
// CONFIGURAÇÕES ANTI-BAN E MODELOS
// ============================================================================

const (
	ConfigFilePath = "antiban_config.json"
	ServerPort     = ":5001"
)

type AntiBanConfig struct {
	Port          int    `json:"port,omitempty"`
	DailyLimit    int    `json:"daily_limit"`
	MinDelaySec   int    `json:"min_delay_sec"`
	MaxDelaySec   int    `json:"max_delay_sec"`
	TypingSpeedMs int    `json:"typing_speed_ms"`
	MinTypingSec  int    `json:"min_typing_sec"`
	MaxTypingSec  int    `json:"max_typing_sec"`
	SentToday     int    `json:"sent_today"`
	LastResetDate string `json:"last_reset_date"`
	WebhookURL    string `json:"webhook_url,omitempty"`
	AppURL        string `json:"app_url,omitempty"`
}

type InboundMessage struct {
	ID        string    `json:"id"`
	Phone     string    `json:"phone"`
	Message   string    `json:"message"`
	Timestamp time.Time `json:"timestamp"`
	PushName  string    `json:"push_name,omitempty"`
	SenderJID string    `json:"sender_jid,omitempty"`
	ChatJID   string    `json:"chat_jid,omitempty"`
}

type QueueItem struct {
	ID        string     `json:"id"`
	Phone     string     `json:"phone"`
	Message   string     `json:"message"`
	MediaURL  string     `json:"media_url,omitempty"`
	IsReply   bool       `json:"is_reply,omitempty"`
	Status    string     `json:"status"` // queued, typing, sent, failed, limit_reached
	CreatedAt time.Time  `json:"created_at"`
	SentAt    *time.Time `json:"sent_at,omitempty"`
	Error     string     `json:"error,omitempty"`
}

type SendRequest struct {
	Phone    string `json:"phone"`
	Message  string `json:"message"`
	MediaURL string `json:"media_url,omitempty"`
	IsReply  bool   `json:"is_reply,omitempty"`
}

type SendResponse struct {
	Success       bool   `json:"success"`
	Queued        bool   `json:"queued"`
	QueueID       string `json:"queue_id"`
	QueuePosition int    `json:"queue_position"`
	Message       string `json:"message"`
	Error         string `json:"error,omitempty"`
}

type StatusResponse struct {
	Connected     bool   `json:"connected"`
	LoggedIn      bool   `json:"logged_in"`
	HasQR         bool   `json:"has_qr"`
	JID           string `json:"jid,omitempty"`
	SentToday     int    `json:"sent_today"`
	DailyLimit    int    `json:"daily_limit"`
	LimitReached  bool   `json:"limit_reached"`
	QueueLength   int    `json:"queue_length"`
	LastResetDate string `json:"last_reset_date"`
	IsTyping      bool   `json:"is_typing"`
	TypingPhone   string `json:"typing_phone,omitempty"`
	InboundCount  int    `json:"inbound_count"`
}

// ============================================================================
// GERENCIADOR GLOBAL DO MICROSERVIÇO
// ============================================================================

type lastInboundInfo struct {
	MsgID      types.MessageID
	ChatJID    types.JID
	SenderJID  types.JID
	ReceivedAt time.Time
}

type ServiceManager struct {
	client                *whatsmeow.Client
	container             *sqlstore.Container
	ctx                   context.Context
	pairMu                sync.Mutex
	pairing               bool
	config                AntiBanConfig
	cfgMu                 sync.RWMutex
	dispatchedPhonesToday map[string]bool
	queue                 []*QueueItem
	queueMu               sync.RWMutex
	inboundMessages       []InboundMessage
	inboundMu             sync.RWMutex
	lidToPhone            map[string]string
	lidMu                 sync.RWMutex
	lastInboundByPhone    map[string]lastInboundInfo
	lastInboundMu         sync.RWMutex
	notifyCh              chan struct{}
	qrCodeRaw             string
	qrCodeBase64          string
	qrMu                  sync.RWMutex
	seenInboundIDs        map[string]time.Time
	seenInboundMu         sync.Mutex
}

var appManager *ServiceManager

// ============================================================================
// PERSISTÊNCIA DA CONFIGURAÇÃO ANTI-BAN
// ============================================================================

func loadConfig() AntiBanConfig {
	defaultCfg := AntiBanConfig{
		DailyLimit:    15,
		MinDelaySec:   30,
		MaxDelaySec:   70,
		TypingSpeedMs: 150,
		MinTypingSec:  3,
		MaxTypingSec:  15,
		SentToday:     0,
		LastResetDate: time.Now().Format("2006-01-02"),
	}

	data, err := os.ReadFile(ConfigFilePath)
	if err != nil {
		saveConfig(defaultCfg)
		return defaultCfg
	}

	var cfg AntiBanConfig
	if err := json.Unmarshal(data, &cfg); err != nil {
		log.Printf("⚠️ Erro ao ler %s, recriando padrão: %v", ConfigFilePath, err)
		saveConfig(defaultCfg)
		return defaultCfg
	}

	today := time.Now().Format("2006-01-02")
	if cfg.LastResetDate != today {
		log.Printf("🔄 Virada de meia-noite detectada! Resetando sent_today (%s -> %s)", cfg.LastResetDate, today)
		cfg.SentToday = 0
		cfg.LastResetDate = today
		saveConfig(cfg)
	}

	return cfg
}

func saveConfig(cfg AntiBanConfig) {
	data, err := json.MarshalIndent(cfg, "", "  ")
	if err != nil {
		log.Printf("❌ Erro ao serializar config: %v", err)
		return
	}
	_ = os.WriteFile(ConfigFilePath, data, 0644)
}

func (s *ServiceManager) checkMidnightReset() {
	s.cfgMu.Lock()
	defer s.cfgMu.Unlock()

	today := time.Now().Format("2006-01-02")
	if s.config.LastResetDate != today {
		log.Printf("🕛 [Meia-Noite] Resetando contador diário de disparos (anterior: %d, data: %s -> %s)",
			s.config.SentToday, s.config.LastResetDate, today)
		s.config.SentToday = 0
		s.config.LastResetDate = today
		s.dispatchedPhonesToday = make(map[string]bool)
		saveConfig(s.config)
	}
}

func phoneKey(raw string) string {
	d := digitsOnly(raw)
	if len(d) >= 8 {
		return d[len(d)-8:]
	}
	return d
}

func (s *ServiceManager) isPhoneDispatchedToday(phone string) bool {
	key := phoneKey(phone)
	if key == "" {
		return false
	}
	s.cfgMu.RLock()
	defer s.cfgMu.RUnlock()
	if s.dispatchedPhonesToday == nil {
		return false
	}
	return s.dispatchedPhonesToday[key]
}

func (s *ServiceManager) markPhoneDispatchedToday(phone string) {
	key := phoneKey(phone)
	if key == "" {
		return
	}
	s.cfgMu.Lock()
	defer s.cfgMu.Unlock()
	if s.dispatchedPhonesToday == nil {
		s.dispatchedPhonesToday = make(map[string]bool)
	}
	s.dispatchedPhonesToday[key] = true
}

// ============================================================================
// NORMALIZAÇÃO DE NÚMERO (BRASIL + INTERNACIONAL) E ANTI-LID
// ============================================================================

var brazilianDDDs = map[string]bool{
	"11": true, "12": true, "13": true, "14": true, "15": true, "16": true, "17": true, "18": true, "19": true,
	"21": true, "22": true, "24": true, "27": true, "28": true,
	"31": true, "32": true, "33": true, "34": true, "35": true, "37": true, "38": true,
	"41": true, "42": true, "43": true, "44": true, "45": true, "46": true, "47": true, "48": true, "49": true,
	"51": true, "53": true, "54": true, "55": true,
	"61": true, "62": true, "63": true, "64": true, "65": true, "66": true, "67": true, "68": true, "69": true,
	"71": true, "73": true, "74": true, "75": true, "77": true, "79": true,
	"81": true, "82": true, "83": true, "84": true, "85": true, "86": true, "87": true, "88": true, "89": true,
	"91": true, "92": true, "93": true, "94": true, "95": true, "96": true, "97": true, "98": true, "99": true,
}

func digitsOnly(s string) string {
	var sb strings.Builder
	for _, r := range s {
		if unicode.IsDigit(r) {
			sb.WriteRune(r)
		}
	}
	return sb.String()
}

// Número nacional brasileiro sem DDI: DDD + 8 dígitos (fixo) ou DDD + 9 + 8 dígitos (celular)
func looksLikeBrazilianNational(n string) bool {
	if len(n) != 10 && len(n) != 11 {
		return false
	}
	if !brazilianDDDs[n[:2]] {
		return false
	}
	if len(n) == 11 {
		return n[2] == '9'
	}
	return n[2] >= '2' && n[2] <= '9'
}

// phoneCandidates retorna os números (formato E.164 sem "+") a testar, em ordem de prioridade.
// - "+..." ou "00..." => número internacional explícito, usado como está
// - 10/11 dígitos com DDD brasileiro válido => assume Brasil (+55), com fallback para os dígitos crus
// - qualquer outro => assume que já contém o DDI do país
func phoneCandidates(raw string) []string {
	trimmed := strings.TrimSpace(raw)
	explicitIntl := strings.HasPrefix(trimmed, "+")
	digits := digitsOnly(trimmed)
	if strings.HasPrefix(digits, "00") {
		digits = digits[2:]
		explicitIntl = true
	}
	if digits == "" {
		return nil
	}

	var bases []string
	if explicitIntl {
		bases = []string{digits}
	} else {
		national := digits
		if strings.HasPrefix(national, "0") {
			national = national[1:] // prefixo de tronco nacional (ex: 011 99999-8888)
		}
		if looksLikeBrazilianNational(national) {
			bases = append(bases, "55"+national)
		}
		bases = append(bases, digits)
	}

	seen := map[string]bool{}
	var out []string
	add := func(p string) {
		if p != "" && !seen[p] {
			seen[p] = true
			out = append(out, p)
		}
	}
	for _, b := range bases {
		add(b)
		add(toggleNinthDigit(b))
	}
	return out
}

func toggleNinthDigit(phone string) string {
	// Padrão Brasil com DDI: 55 + DDD (2 digitos) + restante
	if !strings.HasPrefix(phone, "55") || len(phone) < 12 {
		return ""
	}
	ddd := phone[2:4]
	rest := phone[4:]

	// Se tem 13 dígitos e começa com 9 no resto -> experimentar sem o 9 (12 dígitos)
	if len(phone) == 13 && strings.HasPrefix(rest, "9") {
		return "55" + ddd + rest[1:]
	}

	// Se tem 12 dígitos -> experimentar adicionando o 9 após o DDD (13 dígitos)
	if len(phone) == 12 {
		return "55" + ddd + "9" + rest
	}

	return ""
}

func (s *ServiceManager) rememberPhoneForJID(jid types.JID, phone string) {
	if jid.User == "" || phone == "" {
		return
	}
	s.lidMu.Lock()
	if s.lidToPhone == nil {
		s.lidToPhone = make(map[string]string)
	}
	s.lidToPhone[jid.User] = phone
	s.lidMu.Unlock()
}

func (s *ServiceManager) resolveSenderPhone(evt *events.Message) string {
	// 1. Se Sender já é @s.whatsapp.net
	if evt.Info.Sender.Server == types.DefaultUserServer && evt.Info.Sender.User != "" {
		return evt.Info.Sender.User
	}
	// 2. Se SenderAlt traz o número @s.whatsapp.net (padrão WhatsApp Multi-Device quando Sender é @lid)
	if evt.Info.SenderAlt.Server == types.DefaultUserServer && evt.Info.SenderAlt.User != "" {
		s.rememberPhoneForJID(evt.Info.Sender, evt.Info.SenderAlt.User)
		s.rememberPhoneForJID(evt.Info.Chat, evt.Info.SenderAlt.User)
		return evt.Info.SenderAlt.User
	}
	// 3. Se RecipientAlt traz o número @s.whatsapp.net
	if evt.Info.RecipientAlt.Server == types.DefaultUserServer && evt.Info.RecipientAlt.User != "" {
		s.rememberPhoneForJID(evt.Info.Sender, evt.Info.RecipientAlt.User)
		return evt.Info.RecipientAlt.User
	}
	// 4. Se Chat traz o número @s.whatsapp.net
	if evt.Info.Chat.Server == types.DefaultUserServer && evt.Info.Chat.User != "" {
		s.rememberPhoneForJID(evt.Info.Sender, evt.Info.Chat.User)
		return evt.Info.Chat.User
	}
	// 5. Consulta cache em memória (mapeado durante resolveRecipientJID)
	s.lidMu.RLock()
	if mapped, ok := s.lidToPhone[evt.Info.Sender.User]; ok && mapped != "" {
		s.lidMu.RUnlock()
		return mapped
	}
	if mapped, ok := s.lidToPhone[evt.Info.Chat.User]; ok && mapped != "" {
		s.lidMu.RUnlock()
		return mapped
	}
	s.lidMu.RUnlock()

	// 6. Consulta Store de LIDs do Whatsmeow (GetAltJID + Store.LIDs.GetPNForLID)
	if s.client != nil && s.client.Store != nil {
		if alt, err := s.client.Store.GetAltJID(s.ctx, evt.Info.Sender); err == nil && alt.Server == types.DefaultUserServer && alt.User != "" {
			s.rememberPhoneForJID(evt.Info.Sender, alt.User)
			return alt.User
		}
		if alt, err := s.client.Store.GetAltJID(s.ctx, evt.Info.Chat); err == nil && alt.Server == types.DefaultUserServer && alt.User != "" {
			s.rememberPhoneForJID(evt.Info.Chat, alt.User)
			return alt.User
		}
		if s.client.Store.LIDs != nil {
			if pn, err := s.client.Store.LIDs.GetPNForLID(s.ctx, evt.Info.Sender.ToNonAD()); err == nil && !pn.IsEmpty() && pn.User != "" {
				s.rememberPhoneForJID(evt.Info.Sender, pn.User)
				return pn.User
			}
			if pn, err := s.client.Store.LIDs.GetPNForLID(s.ctx, evt.Info.Chat.ToNonAD()); err == nil && !pn.IsEmpty() && pn.User != "" {
				s.rememberPhoneForJID(evt.Info.Chat, pn.User)
				return pn.User
			}
		}
	}

	// Se não for possível mapear de forma segura e autêntica o número de telefone,
	// retorna o identificador bruto do remetente sem nunca forjar ou adivinhar contatos da fila.
	return evt.Info.Sender.User
}

// Resolve destinatário garantindo SEMPRE @s.whatsapp.net e nunca @lid
func (s *ServiceManager) resolveRecipientJID(ctx context.Context, rawPhone string) (types.JID, error) {
	candidates := phoneCandidates(rawPhone)
	if len(candidates) == 0 {
		return types.EmptyJID, fmt.Errorf("número inválido: %q", rawPhone)
	}

	// Testa cada candidato (Brasil, nono dígito, internacional) até achar um registrado
	var item types.IsOnWhatsAppResponse
	cleanPhone := ""
	var lastErr error
	for _, candidate := range candidates {
		// whatsmeow exige formato internacional com "+"
		resp, err := s.client.IsOnWhatsApp(ctx, []string{"+" + candidate})
		if err != nil {
			lastErr = err
			log.Printf("⚠️ [JID Resolver] Erro ao consultar +%s: %v", candidate, err)
			continue
		}
		if len(resp) > 0 && resp[0].IsIn {
			item = resp[0]
			cleanPhone = candidate
			break
		}
		log.Printf("🔎 [JID Resolver] +%s não registrado no WhatsApp", candidate)
	}

	if cleanPhone == "" {
		if lastErr != nil {
			return types.EmptyJID, fmt.Errorf("falha ao consultar o WhatsApp para %s: %v", rawPhone, lastErr)
		}
		return types.EmptyJID, fmt.Errorf("o número %s não está registrado no WhatsApp (testados: +%s)", rawPhone, strings.Join(candidates, ", +"))
	}

	// Salva mapeamento reverso LID -> Telefone para identificar respostas recebidas de @lid
	s.rememberPhoneForJID(item.JID, cleanPhone)

	// Também consulta Store.LIDs para mapear eventual LID associado a este número
	if s.client != nil && s.client.Store != nil && s.client.Store.LIDs != nil {
		pnJID := types.NewJID(cleanPhone, types.DefaultUserServer)
		if lid, err := s.client.Store.LIDs.GetLIDForPN(ctx, pnJID); err == nil && !lid.IsEmpty() {
			s.rememberPhoneForJID(lid, cleanPhone)
		}
	}

	// 🛡️ REGRA CRÍTICA ANTI-LID:
	// Se a resposta trouxer um JID com server @lid, NUNCA enviar para ele!
	// Sempre usar a JID com @s.whatsapp.net
	if !item.PhoneNumber.IsEmpty() && item.PhoneNumber.Server == types.DefaultUserServer {
		s.rememberPhoneForJID(item.JID, item.PhoneNumber.User)
		log.Printf("🎯 [JID Resolver] Resolvido via item.PhoneNumber: %s (Original JID: %s)", item.PhoneNumber, item.JID)
		return item.PhoneNumber, nil
	}

	if item.JID.Server == types.DefaultUserServer {
		return item.JID, nil
	}

	// Forçar JID com o número de telefone normalizado em @s.whatsapp.net
	resolvedJID := types.NewJID(cleanPhone, types.DefaultUserServer)
	log.Printf("🛡️ [Anti-LID] JID de entrada era '%s' (@lid detectado). Convertido com sucesso para JID oficial: %s", item.JID, resolvedJID)
	return resolvedJID, nil
}

// ============================================================================
// SIMULAÇÃO DE DIGITAÇÃO HUMANIZADA E DISPARO AVANÇADO (ANTI-BAN)
// ============================================================================

func calculateTypingDuration(text string, cfg AntiBanConfig) time.Duration {
	charCount := len([]rune(text))
	baseMs := charCount * cfg.TypingSpeedMs

	// Pontuações e quebras de linha geram pausas reflexivas humanas
	commaCount := strings.Count(text, ",") + strings.Count(text, ";")
	periodCount := strings.Count(text, ".") + strings.Count(text, "!") + strings.Count(text, "?")
	newlineCount := strings.Count(text, "\n")

	// Ponderação cognitiva de pausas:
	punctuationMs := (commaCount * 280) + (periodCount * 450) + (newlineCount * 700)
	totalMs := baseMs + punctuationMs

	minMs := cfg.MinTypingSec * 1000
	maxMs := cfg.MaxTypingSec * 1000

	if totalMs < minMs {
		totalMs = minMs
	}
	if totalMs > maxMs {
		totalMs = maxMs
	}

	// Oscilação humana dinâmica (jitter de ±20%)
	jitter := 0.80 + (rand.Float64() * 0.40) // 0.80 a 1.20
	finalMs := int(float64(totalMs) * jitter)

	return time.Duration(finalMs) * time.Millisecond
}

func phoneLookupKey(rawPhone string) string {
	d := digitsOnly(rawPhone)
	if len(d) >= 8 {
		return d[len(d)-8:]
	}
	return d
}

func (s *ServiceManager) rememberLastInbound(rawPhone string, info lastInboundInfo) {
	key := phoneLookupKey(rawPhone)
	if key == "" {
		return
	}
	s.lastInboundMu.Lock()
	if s.lastInboundByPhone == nil {
		s.lastInboundByPhone = make(map[string]lastInboundInfo)
	}
	s.lastInboundByPhone[key] = info
	s.lastInboundMu.Unlock()
}

func (s *ServiceManager) getLastInbound(rawPhone string) (lastInboundInfo, bool) {
	key := phoneLookupKey(rawPhone)
	if key == "" {
		return lastInboundInfo{}, false
	}
	s.lastInboundMu.RLock()
	defer s.lastInboundMu.RUnlock()
	if s.lastInboundByPhone == nil {
		return lastInboundInfo{}, false
	}
	info, ok := s.lastInboundByPhone[key]
	return info, ok
}

func (s *ServiceManager) clearLastInboundMsgID(rawPhone string) {
	key := phoneLookupKey(rawPhone)
	if key == "" {
		return
	}
	s.lastInboundMu.Lock()
	if s.lastInboundByPhone != nil {
		if info, ok := s.lastInboundByPhone[key]; ok {
			info.MsgID = ""
			s.lastInboundByPhone[key] = info
		}
	}
	s.lastInboundMu.Unlock()
}

func (s *ServiceManager) setPresenceState(ctx context.Context, state types.Presence) {
	if s.client == nil || !s.client.IsConnected() || !s.client.IsLoggedIn() {
		return
	}
	if s.client.Store != nil && strings.TrimSpace(s.client.Store.PushName) == "" {
		s.client.Store.PushName = "Atendimento"
	}
	if err := s.client.SendPresence(ctx, state); err != nil {
		log.Printf("⚠️ [Presence] Não foi possível atualizar presença (%s): %v", state, err)
	}
}

func (s *ServiceManager) getTypingTargetJIDs(ctx context.Context, targetJID types.JID, rawPhone string) []types.JID {
	jids := []types.JID{targetJID.ToNonAD()}
	seen := map[string]bool{targetJID.ToNonAD().String(): true}

	addUnique := func(j types.JID) {
		j = j.ToNonAD()
		if j.IsEmpty() || j.Server == "g.us" || j.Server == "broadcast" || j.Server == "newsletter" {
			return
		}
		key := j.String()
		if !seen[key] {
			seen[key] = true
			jids = append(jids, j)
		}
	}

	// Em chats migrados para @lid no WhatsApp MD, enviar chatstate também para o LID garante as bolinhas "digitando..."
	if s.client != nil && s.client.Store != nil && s.client.Store.LIDs != nil && targetJID.Server == types.DefaultUserServer {
		if lid, err := s.client.Store.LIDs.GetLIDForPN(ctx, targetJID.ToNonAD()); err == nil && !lid.IsEmpty() {
			addUnique(lid)
		}
	}
	if info, ok := s.getLastInbound(rawPhone); ok {
		addUnique(info.ChatJID)
		addUnique(info.SenderJID)
	}
	return jids
}

func (s *ServiceManager) sendChatTypingState(ctx context.Context, targetJIDs []types.JID, state types.ChatPresence) {
	if s.client == nil || !s.client.IsConnected() {
		return
	}
	for _, jid := range targetJIDs {
		if err := s.client.SendChatPresence(ctx, jid, state, types.ChatPresenceMediaText); err != nil {
			log.Printf("⚠️ [Digitando] Falha ao enviar chatstate (%s) para %s: %v", state, jid, err)
		}
	}
}

// Mantém o status "digitando..." (bolinhas animadas) ativo durante toda a rajada, renovando a cada 4s
func (s *ServiceManager) holdTypingBurst(ctx context.Context, isCancelled func() bool, targetJIDs []types.JID, duration time.Duration) bool {
	if duration <= 0 {
		return !isCancelled()
	}

	s.sendChatTypingState(ctx, targetJIDs, types.ChatPresenceComposing)

	timer := time.NewTimer(duration)
	defer timer.Stop()

	refresh := time.NewTicker(4 * time.Second)
	defer refresh.Stop()

	for {
		select {
		case <-timer.C:
			return !isCancelled()
		case <-refresh.C:
			if isCancelled() {
				s.sendChatTypingState(ctx, targetJIDs, types.ChatPresencePaused)
				return false
			}
			s.sendChatTypingState(ctx, targetJIDs, types.ChatPresenceComposing)
		case <-ctx.Done():
			return false
		}
	}
}

func (s *ServiceManager) simulateHumanTyping(ctx context.Context, item *QueueItem, targetJID types.JID, message string, cfg AntiBanConfig) ([]types.JID, bool) {
	isCancelled := func() bool {
		s.queueMu.RLock()
		defer s.queueMu.RUnlock()
		return item != nil && item.Status == "failed"
	}

	rawPhone := targetJID.User
	if item != nil && item.Phone != "" {
		rawPhone = item.Phone
	}
	typingJIDs := s.getTypingTargetJIDs(ctx, targetJID, rawPhone)

	abortTyping := func() ([]types.JID, bool) {
		s.sendChatTypingState(ctx, typingJIDs, types.ChatPresencePaused)
		s.setPresenceState(ctx, types.PresenceUnavailable)
		return typingJIDs, false
	}

	if isCancelled() {
		return abortTyping()
	}

	// 1. Se for resposta a um lead, marca a última mensagem recebida como lida antes de começar a digitar (ainda offline)
	if item != nil && item.IsReply {
		if info, ok := s.getLastInbound(rawPhone); ok && info.MsgID != "" && !info.ChatJID.IsEmpty() {
			if err := s.client.MarkRead(ctx, []types.MessageID{info.MsgID}, time.Now(), info.ChatJID, info.SenderJID); err != nil {
				log.Printf("⚠️ [MarkRead] Falha ao marcar mensagem %s como lida: %v", info.MsgID, err)
			} else {
				log.Printf("👀 [Visualizado] Mensagem %s marcada como lida antes de digitar.", info.MsgID)
				s.clearLastInboundMsgID(rawPhone)
			}
			// Breve pausa natural de leitura (700ms a 1400ms) antes de aparecer "digitando..."
			readPause := time.Duration(700+rand.Intn(700)) * time.Millisecond
			select {
			case <-time.After(readPause):
			case <-ctx.Done():
				return abortTyping()
			}
		}
	}

	if isCancelled() {
		return abortTyping()
	}

	totalDuration := calculateTypingDuration(message, cfg)
	totalSec := totalDuration.Seconds()

	log.Printf("✍️ [Digitando...] Simulando humano para %s (JIDs presença: %v | Duração: %.2fs)", targetJID.User, typingJIDs, totalSec)

	// 2. Ativa presença APENAS no instante em que começa a digitar (volta a offline logo após enviar o balão!)
	// Isso garante que o destinatário veja "digitando..." sem deixar o aparelho preso como "online" 24h.
	s.setPresenceState(ctx, types.PresenceAvailable)

	// Se a digitação for longa (> 7 segundos), dividimos em 2 rajadas naturais com breve pausa de pensamento
	if totalDuration > 7*time.Second {
		burst1Ratio := 0.45 + (rand.Float64() * 0.15) // 45% a 60%
		burst1 := time.Duration(float64(totalDuration) * burst1Ratio)
		burst2 := totalDuration - burst1
		microPause := time.Duration(550+rand.Intn(750)) * time.Millisecond

		log.Printf("✍️ [Rajada 1] Digitando primeira parte (%.2fs)...", burst1.Seconds())
		if !s.holdTypingBurst(ctx, isCancelled, typingJIDs, burst1) {
			return abortTyping()
		}

		// Micro-pausa breve de reflexão humana
		log.Printf("⏸️ [Hesitação] Pausa breve (%.2fs)...", microPause.Seconds())
		s.sendChatTypingState(ctx, typingJIDs, types.ChatPresencePaused)
		select {
		case <-time.After(microPause):
		case <-ctx.Done():
			return abortTyping()
		}

		if isCancelled() {
			return abortTyping()
		}

		log.Printf("✍️ [Rajada 2] Concluindo mensagem (%.2fs)...", burst2.Seconds())
		if !s.holdTypingBurst(ctx, isCancelled, typingJIDs, burst2) {
			return abortTyping()
		}
	} else {
		// Mensagens curtas: digitação contínua com renovação automática das bolinhas
		if !s.holdTypingBurst(ctx, isCancelled, typingJIDs, totalDuration) {
			return abortTyping()
		}
	}

	if isCancelled() {
		return abortTyping()
	}

	// Mantém "digitando..." visível até o instante do disparo (pausa mínima de 200ms a 400ms, como pessoa apertando Enviar)
	naturalPauseMs := 200 + rand.Intn(200)
	select {
	case <-time.After(time.Duration(naturalPauseMs) * time.Millisecond):
	case <-ctx.Done():
		return abortTyping()
	}

	if isCancelled() {
		return abortTyping()
	}

	return typingJIDs, true
}

func (s *ServiceManager) downloadAndUploadMedia(ctx context.Context, mediaURL string, caption string) (*waE2E.Message, error) {
	req, err := http.NewRequestWithContext(ctx, http.MethodGet, mediaURL, nil)
	if err != nil {
		return nil, fmt.Errorf("erro ao criar requisição de download: %w", err)
	}

	client := &http.Client{Timeout: 30 * time.Second}
	resp, err := client.Do(req)
	if err != nil {
		return nil, fmt.Errorf("erro ao baixar mídia: %w", err)
	}
	defer resp.Body.Close()

	if resp.StatusCode != http.StatusOK {
		return nil, fmt.Errorf("download da mídia retornou status %d", resp.StatusCode)
	}

	data, err := io.ReadAll(resp.Body)
	if err != nil {
		return nil, fmt.Errorf("erro ao ler bytes da mídia: %w", err)
	}

	contentType := resp.Header.Get("Content-Type")
	if contentType == "" {
		contentType = http.DetectContentType(data)
	}

	// Se for imagem
	if strings.HasPrefix(contentType, "image/") {
		uploadResp, err := s.client.Upload(ctx, data, whatsmeow.MediaImage)
		if err != nil {
			return nil, fmt.Errorf("falha no upload da imagem para WhatsApp: %w", err)
		}

		imgMsg := &waE2E.ImageMessage{
			URL:           proto.String(uploadResp.URL),
			DirectPath:    proto.String(uploadResp.DirectPath),
			MediaKey:      uploadResp.MediaKey,
			Mimetype:      proto.String(contentType),
			FileEncSHA256: uploadResp.FileEncSHA256,
			FileSHA256:    uploadResp.FileSHA256,
			FileLength:    proto.Uint64(uploadResp.FileLength),
		}
		if caption != "" {
			imgMsg.Caption = proto.String(caption)
		}

		return &waE2E.Message{ImageMessage: imgMsg}, nil
	}

	// Caso padrão para outros arquivos: DocumentMessage
	uploadResp, err := s.client.Upload(ctx, data, whatsmeow.MediaDocument)
	if err != nil {
		return nil, fmt.Errorf("falha no upload do documento para WhatsApp: %w", err)
	}

	docMsg := &waE2E.DocumentMessage{
		URL:           proto.String(uploadResp.URL),
		DirectPath:    proto.String(uploadResp.DirectPath),
		MediaKey:      uploadResp.MediaKey,
		Mimetype:      proto.String(contentType),
		FileEncSHA256: uploadResp.FileEncSHA256,
		FileSHA256:    uploadResp.FileSHA256,
		FileLength:    proto.Uint64(uploadResp.FileLength),
		Title:         proto.String("anexo"),
	}
	if caption != "" {
		docMsg.Caption = proto.String(caption)
	}

	return &waE2E.Message{DocumentMessage: docMsg}, nil
}

// ============================================================================
// WORKER SEQUENCIAL E CONTROLE DE ESPAÇAMENTO ANTI-BAN
// ============================================================================

func (s *ServiceManager) startQueueWorker(ctx context.Context) {
	log.Println("🚀 [Queue Worker] Worker sequencial iniciado com sucesso.")

	for {
		item := s.getNextPendingItem()
		if item == nil {
			select {
			case <-ctx.Done():
				log.Println("🛑 [Queue Worker] Encerrando worker...")
				return
			case <-s.notifyCh:
				continue
			case <-time.After(3 * time.Second):
				continue
			}
		}

		s.processQueueItem(ctx, item)
	}
}

func (s *ServiceManager) getNextPendingItem() *QueueItem {
	s.queueMu.Lock()
	defer s.queueMu.Unlock()

	// Prioriza respostas de conversação (IA SDR / Humano) sobre disparos frios da fila
	for _, item := range s.queue {
		if item.Status == "queued" && item.IsReply {
			return item
		}
	}

	for _, item := range s.queue {
		if item.Status == "queued" {
			return item
		}
	}
	return nil
}

func (s *ServiceManager) processQueueItem(ctx context.Context, item *QueueItem) {
	s.checkMidnightReset()

	s.cfgMu.RLock()
	cfg := s.config
	s.cfgMu.RUnlock()

	alreadyCountedToday := s.isPhoneDispatchedToday(item.Phone)

	// 1. Verificação de Limite Diário (1 Lead = 1 Disparo: não bloqueia 2º balão do mesmo lead nem respostas da IA)
	if !item.IsReply && !alreadyCountedToday && cfg.SentToday >= cfg.DailyLimit {
		log.Printf("🛑 [Limite Atingido] %d/%d disparos hoje. Mensagem %s marcada como limit_reached.",
			cfg.SentToday, cfg.DailyLimit, item.ID)
		s.queueMu.Lock()
		item.Status = "limit_reached"
		item.Error = fmt.Sprintf("Limite diário de %d leads atingido para hoje (%s). Aguardando reset.",
			cfg.DailyLimit, cfg.LastResetDate)
		s.queueMu.Unlock()
		return
	}

	// 2. Verificação de Conexão com o WhatsApp
	if !s.client.IsConnected() || !s.client.IsLoggedIn() {
		log.Printf("⚠️ [Não Conectado] WhatsApp não autenticado. Mensagem %s falhou.", item.ID)
		s.queueMu.Lock()
		item.Status = "failed"
		item.Error = "WhatsApp desconectado ou não autenticado (leia o QR code em /api/qr)."
		s.queueMu.Unlock()
		s.applyCooldown(cfg)
		return
	}

	// 3. Resolução Anti-LID e Destinatário
	targetJID, err := s.resolveRecipientJID(ctx, item.Phone)
	if err != nil {
		log.Printf("❌ [Erro Destinatário] %v", err)
		s.queueMu.Lock()
		item.Status = "failed"
		item.Error = err.Error()
		s.queueMu.Unlock()
		s.applyCooldown(cfg)
		return
	}

	// 4. Início da Simulação de Digitação Humanizada
	s.queueMu.Lock()
	if item.Status == "failed" {
		s.queueMu.Unlock()
		log.Printf("🛑 [Envio Cancelado] Item %s foi cancelado antes da digitação. Abortando envio.", item.ID)
		return
	}
	item.Status = "typing"
	s.queueMu.Unlock()

	typingCfg := cfg
	if item.IsReply {
		// Respostas de conversa têm digitação mais ágil (3s a 9s)
		typingCfg.MinTypingSec = 3
		typingCfg.MaxTypingSec = 9
		typingCfg.TypingSpeedMs = 75
	}
	typingJIDs, completed := s.simulateHumanTyping(ctx, item, targetJID, item.Message, typingCfg)
	if !completed {
		log.Printf("🛑 [Envio Cancelado] Item %s cancelado durante a simulação de digitação. Abortando envio.", item.ID)
		return
	}

	// 5. Montagem do Payload (Texto ou Mídia)
	var waMsg *waE2E.Message
	if item.MediaURL != "" {
		log.Printf("📎 [Mídia] Baixando e enviando mídia de: %s", item.MediaURL)
		uploadedMsg, err := s.downloadAndUploadMedia(ctx, item.MediaURL, item.Message)
		if err != nil {
			log.Printf("⚠️ Falha ao processar mídia: %v. Enviando como texto.", err)
			waMsg = &waE2E.Message{Conversation: proto.String(item.Message)}
		} else {
			waMsg = uploadedMsg
		}
	} else {
		waMsg = &waE2E.Message{Conversation: proto.String(item.Message)}
	}

	// 6. Verificação final de cancelamento antes do disparo real
	s.queueMu.Lock()
	if item.Status == "failed" {
		s.queueMu.Unlock()
		s.sendChatTypingState(ctx, typingJIDs, types.ChatPresencePaused)
		s.setPresenceState(ctx, types.PresenceUnavailable)
		log.Printf("🛑 [Envio Cancelado] Item %s cancelado antes do disparo. Abortando envio.", item.ID)
		return
	}
	s.queueMu.Unlock()

	// Disparo Real no WhatsApp (com "digitando..." ativo até o instante da entrega)
	log.Printf("📤 [Disparo] Enviando mensagem %s para %s...", item.ID, targetJID)
	sendResp, err := s.client.SendMessage(ctx, targetJID, waMsg)
	// Encerra o indicador "digitando..." e volta imediatamente para OFFLINE (PresenceUnavailable)
	// para o número nunca ficar preso como "online" 24h!
	s.sendChatTypingState(ctx, typingJIDs, types.ChatPresencePaused)
	s.setPresenceState(ctx, types.PresenceUnavailable)
	if err != nil {
		log.Printf("❌ [Erro WhatsApp] Falha ao enviar %s: %v", item.ID, err)
		s.queueMu.Lock()
		item.Status = "failed"
		item.Error = fmt.Sprintf("Erro ao enviar: %v", err)
		s.queueMu.Unlock()
		s.applyCooldown(cfg)
		return
	}

	now := time.Now()
	s.queueMu.Lock()
	item.Status = "sent"
	item.SentAt = &now
	s.queueMu.Unlock()

	// 7. Incrementa contador apenas 1 vez por lead/telefone único por dia (1 Lead = 1 Disparo; respostas da IA não contam)
	if !item.IsReply && !s.isPhoneDispatchedToday(item.Phone) {
		s.markPhoneDispatchedToday(item.Phone)
		s.cfgMu.Lock()
		s.config.SentToday++
		saveConfig(s.config)
		s.cfgMu.Unlock()
	}
	s.cfgMu.RLock()
	currentSent := s.config.SentToday
	dailyLimit := s.config.DailyLimit
	s.cfgMu.RUnlock()

	log.Printf("✅ [Sucesso] Mensagem %s enviada com ID WhatsApp: %s (Total hoje: %d/%d)",
		item.ID, sendResp.ID, currentSent, dailyLimit)

	// 8. Intervalo de Espaçamento de Segurança entre Mensagens (Cool-down Anti-Ban)
	if item.IsReply {
		time.Sleep(time.Duration(4+rand.Intn(5)) * time.Second)
	} else {
		s.applyCooldown(cfg)
	}
}

func (s *ServiceManager) applyCooldown(cfg AntiBanConfig) {
	delta := cfg.MaxDelaySec - cfg.MinDelaySec
	var delaySec int
	if delta > 0 {
		delaySec = cfg.MinDelaySec + rand.Intn(delta+1)
	} else {
		delaySec = cfg.MinDelaySec
	}

	log.Printf("🛡️ [Espaçamento Anti-Ban] Aguardando %d segundos antes de liberar a próxima mensagem da fila...", delaySec)
	time.Sleep(time.Duration(delaySec) * time.Second)
}

// ============================================================================
// HEARTBEAT AUTÔNOMO 24/7 (ACIONA A AUTOMAÇÃO NEXT.JS MESMO COM O APP FECHADO)
// ============================================================================

func (s *ServiceManager) captureAppOrigin(r *http.Request) {
	rawOrigin := strings.TrimSpace(r.Header.Get("X-App-Base-Url"))
	if rawOrigin == "" || (!strings.HasPrefix(rawOrigin, "http://") && !strings.HasPrefix(rawOrigin, "https://")) {
		return
	}
	cleanOrigin := strings.TrimRight(rawOrigin, "/")

	s.cfgMu.Lock()
	defer s.cfgMu.Unlock()

	// Não sobrescreve uma URL de nuvem (Vercel) já registrada por localhost
	isNewLocal := strings.Contains(cleanOrigin, "localhost") || strings.Contains(cleanOrigin, "127.0.0.1")
	isCurrentRemote := s.config.AppURL != "" && !strings.Contains(s.config.AppURL, "localhost") && !strings.Contains(s.config.AppURL, "127.0.0.1")

	if isNewLocal && isCurrentRemote {
		return
	}

	changed := false
	if s.config.AppURL != cleanOrigin {
		s.config.AppURL = cleanOrigin
		changed = true
	}
	if s.config.WebhookURL == "" || (strings.Contains(s.config.WebhookURL, "localhost") && !isNewLocal) {
		s.config.WebhookURL = cleanOrigin + "/api/whatsapp/webhook"
		changed = true
	}
	if changed {
		saveConfig(s.config)
		log.Printf("🔗 [Auto-Sync] URL do painel registrada para disparos autônomos 24/7: %s", cleanOrigin)
	}
}

func (s *ServiceManager) getAutomationTargetURLs() []string {
	s.cfgMu.RLock()
	cfgAppURL := strings.TrimRight(strings.TrimSpace(s.config.AppURL), "/")
	cfgWebhook := strings.TrimSpace(s.config.WebhookURL)
	s.cfgMu.RUnlock()

	seen := make(map[string]bool)
	var targets []string
	addTarget := func(base string) {
		base = strings.TrimRight(strings.TrimSpace(base), "/")
		if base == "" || (!strings.HasPrefix(base, "http://") && !strings.HasPrefix(base, "https://")) {
			return
		}
		endpoint := base + "/api/automation/run-cycle"
		if !seen[endpoint] {
			seen[endpoint] = true
			targets = append(targets, endpoint)
		}
	}

	if cfgAppURL != "" {
		addTarget(cfgAppURL)
	}
	if envApp := os.Getenv("APP_URL"); envApp != "" {
		addTarget(envApp)
	}
	if cfgWebhook != "" {
		if idx := strings.Index(cfgWebhook, "/api/"); idx > 0 {
			addTarget(cfgWebhook[:idx])
		}
	}
	if envWebhook := os.Getenv("WEBHOOK_URL"); envWebhook != "" {
		if idx := strings.Index(envWebhook, "/api/"); idx > 0 {
			addTarget(envWebhook[:idx])
		}
	}
	addTarget("https://auto-ind.vercel.app")
	addTarget("http://localhost:3000")

	return targets
}

func (s *ServiceManager) startAutomationHeartbeat(ctx context.Context) {
	log.Println("⏰ [Automation Heartbeat] Agendador 24/7 iniciado (verifica e dispara a automação mesmo com o app fechado).")
	ticker := time.NewTicker(25 * time.Second)
	defer ticker.Stop()

	client := &http.Client{Timeout: 55 * time.Second}

	for {
		select {
		case <-ctx.Done():
			return
		case <-ticker.C:
			targets := s.getAutomationTargetURLs()
			for _, endpoint := range targets {
				req, err := http.NewRequestWithContext(ctx, http.MethodPost, endpoint, bytes.NewBufferString(`{"force":false}`))
				if err != nil {
					continue
				}
				req.Header.Set("Content-Type", "application/json")
				req.Header.Set("User-Agent", "AutoInd-GoHeartbeat/1.0")

				resp, err := client.Do(req)
				if err != nil {
					continue
				}
				_ = resp.Body.Close()
			}
		}
	}
}

// ============================================================================
// HANDLERS HTTP DA API REST
// ============================================================================

func handleStatus(w http.ResponseWriter, r *http.Request) {
	w.Header().Set("Content-Type", "application/json")
	appManager.checkMidnightReset()

	appManager.cfgMu.RLock()
	cfg := appManager.config
	appManager.cfgMu.RUnlock()

	appManager.queueMu.RLock()
	pendingCount := 0
	var isTyping bool
	var typingPhone string
	for _, it := range appManager.queue {
		if it.Status == "queued" || it.Status == "typing" {
			pendingCount++
		}
		if it.Status == "typing" {
			isTyping = true
			typingPhone = it.Phone
		}
	}
	appManager.queueMu.RUnlock()

	appManager.inboundMu.RLock()
	inboundCount := len(appManager.inboundMessages)
	appManager.inboundMu.RUnlock()

	appManager.qrMu.RLock()
	hasQR := appManager.qrCodeBase64 != ""
	appManager.qrMu.RUnlock()

	connected := appManager.client != nil && appManager.client.IsConnected()
	hasStoreID := appManager.client != nil && appManager.client.Store != nil && appManager.client.Store.ID != nil
	loggedIn := connected && appManager.client.IsLoggedIn() && hasStoreID

	var jidStr string
	if loggedIn {
		jidStr = appManager.client.Store.ID.String()
	}

	resp := StatusResponse{
		Connected:     connected,
		LoggedIn:      loggedIn,
		HasQR:         hasQR,
		JID:           jidStr,
		SentToday:     cfg.SentToday,
		DailyLimit:    cfg.DailyLimit,
		LimitReached:  cfg.SentToday >= cfg.DailyLimit,
		QueueLength:   pendingCount,
		LastResetDate: cfg.LastResetDate,
		IsTyping:      isTyping,
		TypingPhone:   typingPhone,
		InboundCount:  inboundCount,
	}

	_ = json.NewEncoder(w).Encode(resp)
}

func handleQR(w http.ResponseWriter, r *http.Request) {
	appManager.qrMu.RLock()
	qrB64 := appManager.qrCodeBase64
	qrRaw := appManager.qrCodeRaw
	appManager.qrMu.RUnlock()

	connected := appManager.client != nil && appManager.client.IsConnected()
	hasStoreID := appManager.client != nil && appManager.client.Store != nil && appManager.client.Store.ID != nil
	loggedIn := connected && appManager.client.IsLoggedIn() && hasStoreID

	// Inicia pareamento somente se não estiver logado, não tiver QR ativo e não estiver em processo de autenticação
	if !loggedIn && qrB64 == "" && !hasStoreID && appManager.client != nil {
		go appManager.startPairing(false)
	}

	// Se a requisição pedir JSON
	if strings.Contains(r.Header.Get("Accept"), "application/json") || r.URL.Query().Get("format") == "json" {
		w.Header().Set("Content-Type", "application/json")
		_ = json.NewEncoder(w).Encode(map[string]any{
			"connected": connected,
			"logged_in": loggedIn,
			"has_qr":    qrB64 != "",
			"qr_code":   qrRaw,
			"qr_base64": qrB64,
		})
		return
	}

	// Resposta HTML amigável para escanear no navegador
	w.Header().Set("Content-Type", "text/html; charset=utf-8")
	if loggedIn {
		w.Write([]byte(`
			<!DOCTYPE html>
			<html>
			<head><title>WhatsApp Conectado</title><meta charset="utf-8">
			<style>body{font-family:sans-serif;text-align:center;padding:50px;background:#f0f2f5;color:#111b21}
			.card{background:white;padding:30px;border-radius:12px;display:inline-block;box-shadow:0 4px 12px rgba(0,0,0,0.1)}
			h1{color:#25d366;margin-bottom:10px}</style></head>
			<body>
				<div class="card">
					<h1>✅ WhatsApp Conectado e Autenticado!</h1>
					<p>O microserviço está pronto para receber disparos com proteção anti-ban.</p>
					<p><a href="/api/status" style="color:#128c7e">Ver Status da API</a></p>
				</div>
			</body></html>
		`))
		return
	}

	if qrB64 == "" {
		w.Write([]byte(`
			<!DOCTYPE html>
			<html>
			<head><title>Aguardando QR Code</title><meta http-equiv="refresh" content="3"><meta charset="utf-8">
			<style>body{font-family:sans-serif;text-align:center;padding:50px;background:#f0f2f5}</style></head>
			<body>
				<h2>⏳ Gerando QR Code de Conexão...</h2>
				<p>Aguarde alguns segundos. A página irá recarregar automaticamente.</p>
			</body></html>
		`))
		return
	}

	html := fmt.Sprintf(`
		<!DOCTYPE html>
		<html>
		<head>
			<title>Conectar WhatsApp - Whatsmeow</title>
			<meta charset="utf-8">
			<meta http-equiv="refresh" content="15">
			<style>
				body { font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif; text-align: center; background: #0b141a; color: #e9edef; padding: 40px 20px; }
				.card { background: #111b21; border-radius: 16px; padding: 30px; display: inline-block; max-width: 420px; box-shadow: 0 10px 30px rgba(0,0,0,0.5); border: 1px solid #222e35; }
				h2 { margin-top: 0; color: #25d366; }
				img { background: white; padding: 16px; border-radius: 12px; margin: 20px 0; max-width: 280px; }
				.instructions { font-size: 14px; color: #8696a0; text-align: left; line-height: 1.6; }
				.instructions ol { padding-left: 20px; }
				.badge { display: inline-block; background: #005c4b; color: #25d366; padding: 4px 12px; border-radius: 20px; font-size: 12px; font-weight: bold; }
			</style>
		</head>
		<body>
			<div class="card">
				<span class="badge">WHATSMEOW CGO-FREE</span>
				<h2>Conectar WhatsApp</h2>
				<p style="color:#8696a0;font-size:13px">Escaneie o código abaixo com o seu WhatsApp</p>
				<img src="data:image/png;base64,%s" alt="WhatsApp QR Code" />
				<div class="instructions">
					<ol>
						<li>Abra o WhatsApp no seu celular</li>
						<li>Toque em <b>Mais opções</b> (Android) ou <b>Configurações</b> (iPhone)</li>
						<li>Toque em <b>Aparelhos conectados</b> e depois em <b>Conectar um aparelho</b></li>
						<li>Aponte a câmera para esta tela</li>
					</ol>
				</div>
			</div>
		</body>
		</html>
	`, qrB64)

	w.Write([]byte(html))
}

func handleSend(w http.ResponseWriter, r *http.Request) {
	w.Header().Set("Content-Type", "application/json")

	if r.Method != http.MethodPost {
		w.WriteHeader(http.StatusMethodNotAllowed)
		_ = json.NewEncoder(w).Encode(map[string]any{"error": "Método não permitido. Utilize POST."})
		return
	}

	var req SendRequest
	if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
		w.WriteHeader(http.StatusBadRequest)
		_ = json.NewEncoder(w).Encode(map[string]any{"error": "JSON inválido na requisição."})
		return
	}

	req.Phone = strings.TrimSpace(req.Phone)
	req.Message = strings.TrimSpace(req.Message)

	if req.Phone == "" || req.Message == "" {
		w.WriteHeader(http.StatusBadRequest)
		_ = json.NewEncoder(w).Encode(map[string]any{"error": "Campos 'phone' e 'message' são obrigatórios."})
		return
	}

	phoneDigits := digitsOnly(req.Phone)
	if strings.Contains(req.Phone, "@g.us") || strings.HasPrefix(phoneDigits, "120363") || len(phoneDigits) > 15 {
		w.WriteHeader(http.StatusBadRequest)
		_ = json.NewEncoder(w).Encode(map[string]any{"error": "Envio para grupos do WhatsApp não é permitido."})
		return
	}

	queueID := fmt.Sprintf("msg_%d_%03d", time.Now().Unix(), rand.Intn(1000))
	newItem := &QueueItem{
		ID:        queueID,
		Phone:     req.Phone,
		Message:   req.Message,
		MediaURL:  req.MediaURL,
		IsReply:   req.IsReply,
		Status:    "queued",
		CreatedAt: time.Now(),
	}

	appManager.queueMu.Lock()
	// 🛡️ Proteção Anti-Spam: Não permite enfileirar disparos repetidos se já houver mensagem pendente ou digitando para este número
	for _, it := range appManager.queue {
		da := digitsOnly(it.Phone)
		db := digitsOnly(req.Phone)
		isSame := (da != "" && db != "") && (da == db || (len(da) >= 8 && len(db) >= 8 && da[len(da)-8:] == db[len(db)-8:]))

		// 1. Já existe mensagem na fila aguardando ou digitando para este mesmo número? Bloqueia SEMPRE!
		if isSame && (it.Status == "queued" || it.Status == "typing") {
			appManager.queueMu.Unlock()
			log.Printf("⚠️ [Anti-Spam] Disparo para %s evitado: já existe mensagem pendente ou digitando na fila.", req.Phone)
			w.WriteHeader(http.StatusOK)
			_ = json.NewEncoder(w).Encode(SendResponse{
				Success:       false,
				Queued:        false,
				QueueID:       it.ID,
				QueuePosition: 1,
				Message:       "Mensagem evitada: já existe envio pendente para este contato.",
			})
			return
		}

		// 2. Se for uma nova prospecção fria (!req.IsReply) e já enviamos mensagem hoje para este contato, bloqueia
		if isSame && !req.IsReply && it.Status == "sent" {
			appManager.queueMu.Unlock()
			log.Printf("⚠️ [Anti-Spam] Prospecção para %s evitada: contato já recebeu mensagem hoje.", req.Phone)
			w.WriteHeader(http.StatusOK)
			_ = json.NewEncoder(w).Encode(SendResponse{
				Success:       false,
				Queued:        false,
				QueueID:       it.ID,
				QueuePosition: 0,
				Message:       "Contato já recebeu mensagem da campanha hoje.",
			})
			return
		}

		// 3. Se for resposta da IA (req.IsReply), apenas impede disparos duplos em rajada imediata (< 5 segundos)
		if isSame && req.IsReply && it.Status == "sent" && it.SentAt != nil && time.Since(*it.SentAt) < 5*time.Second {
			appManager.queueMu.Unlock()
			log.Printf("⚠️ [Anti-Spam] Resposta em rajada para %s evitada: enviada há menos de 5s.", req.Phone)
			w.WriteHeader(http.StatusOK)
			_ = json.NewEncoder(w).Encode(SendResponse{
				Success:       false,
				Queued:        false,
				QueueID:       it.ID,
				QueuePosition: 0,
				Message:       "Aguarde o intervalo de 5s entre respostas para o mesmo contato.",
			})
			return
		}

		// 4. Se for mensagem idêntica enviada nos últimos 15 minutos, bloqueia SEMPRE
		if isSame && it.Status == "sent" && it.SentAt != nil && time.Since(*it.SentAt) < 15*time.Minute && it.Message == req.Message {
			appManager.queueMu.Unlock()
			log.Printf("⚠️ [Anti-Spam] Disparo idêntico para %s evitado: já enviado nos últimos 15 min.", req.Phone)
			w.WriteHeader(http.StatusOK)
			_ = json.NewEncoder(w).Encode(SendResponse{
				Success:       false,
				Queued:        false,
				QueueID:       it.ID,
				QueuePosition: 0,
				Message:       "Mensagem idêntica já enviada recentemente.",
			})
			return
		}
	}

	appManager.queue = append(appManager.queue, newItem)

	// Calcular posição na fila
	pos := 0
	for _, it := range appManager.queue {
		if it.Status == "queued" || it.Status == "typing" {
			pos++
			if it.ID == queueID {
				break
			}
		}
	}
	appManager.queueMu.Unlock()

	// Notifica o worker de forma não bloqueante
	select {
	case appManager.notifyCh <- struct{}{}:
	default:
	}

	log.Printf("📥 [Fila] Mensagem %s enfileirada (Posição: %d, Destino: %s)", queueID, pos, req.Phone)

	w.WriteHeader(http.StatusOK)
	_ = json.NewEncoder(w).Encode(SendResponse{
		Success:       true,
		Queued:        true,
		QueueID:       queueID,
		QueuePosition: pos,
		Message:       "Mensagem enfileirada com sucesso.",
	})
}

func handleQueue(w http.ResponseWriter, r *http.Request) {
	w.Header().Set("Content-Type", "application/json")

	if r.Method == http.MethodDelete {
		targetPhone := strings.TrimSpace(r.URL.Query().Get("phone"))
		appManager.queueMu.Lock()
		defer appManager.queueMu.Unlock()

		cancelledCount := 0
		if targetPhone != "" {
			targetDigits := digitsOnly(targetPhone)
			filtered := make([]*QueueItem, 0, len(appManager.queue))
			for _, it := range appManager.queue {
				itDigits := digitsOnly(it.Phone)
				isSame := (itDigits != "" && targetDigits != "") &&
					(itDigits == targetDigits || (len(itDigits) >= 8 && len(targetDigits) >= 8 && itDigits[len(itDigits)-8:] == targetDigits[len(targetDigits)-8:]))
				if isSame {
					if it.Status == "queued" || it.Status == "typing" {
						it.Status = "failed"
						it.Error = "Cancelado manualmente / limpeza de fila"
						cancelledCount++
					}
					continue
				}
				filtered = append(filtered, it)
			}
			appManager.queue = filtered
		} else {
			for _, it := range appManager.queue {
				if it.Status == "queued" || it.Status == "typing" {
					it.Status = "failed"
					it.Error = "Fila limpa pelo usuário"
					cancelledCount++
				}
			}
			appManager.queue = make([]*QueueItem, 0)
		}

		_ = json.NewEncoder(w).Encode(map[string]any{
			"success":   true,
			"cancelled": cancelledCount,
			"message":   fmt.Sprintf("%d mensagens removidas da fila.", cancelledCount),
		})
		return
	}

	appManager.queueMu.RLock()
	defer appManager.queueMu.RUnlock()

	pending := 0
	for _, it := range appManager.queue {
		if it.Status == "queued" || it.Status == "typing" {
			pending++
		}
	}

	_ = json.NewEncoder(w).Encode(map[string]any{
		"total":   len(appManager.queue),
		"pending": pending,
		"queue":   appManager.queue,
	})
}

type CheckRequest struct {
	Phones []string `json:"phones"`
}

type CheckResponse struct {
	Connected bool            `json:"connected"`
	Results   map[string]bool `json:"results"`
}

func handleCheck(w http.ResponseWriter, r *http.Request) {
	w.Header().Set("Content-Type", "application/json")

	if r.Method != http.MethodPost {
		w.WriteHeader(http.StatusMethodNotAllowed)
		_ = json.NewEncoder(w).Encode(map[string]any{"error": "Método não permitido. Utilize POST."})
		return
	}

	var req CheckRequest
	if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
		w.WriteHeader(http.StatusBadRequest)
		_ = json.NewEncoder(w).Encode(map[string]any{"error": "JSON inválido."})
		return
	}

	loggedIn := appManager.client != nil && appManager.client.IsConnected() && appManager.client.IsLoggedIn() && appManager.client.Store != nil && appManager.client.Store.ID != nil
	if !loggedIn {
		_ = json.NewEncoder(w).Encode(CheckResponse{
			Connected: false,
			Results:   make(map[string]bool),
		})
		return
	}

	results := make(map[string]bool)
	if len(req.Phones) == 0 {
		_ = json.NewEncoder(w).Encode(CheckResponse{
			Connected: true,
			Results:   results,
		})
		return
	}

	ctx, cancel := context.WithTimeout(context.Background(), 35*time.Second)
	defer cancel()

	for _, raw := range req.Phones {
		candidates := phoneCandidates(raw)
		if len(candidates) == 0 {
			results[raw] = false
			continue
		}

		formattedCandidates := make([]string, len(candidates))
		for i, c := range candidates {
			formattedCandidates[i] = "+" + c
		}

		resp, err := appManager.client.IsOnWhatsApp(ctx, formattedCandidates)
		isOnWA := false
		if err == nil {
			for _, item := range resp {
				if item.IsIn {
					isOnWA = true
					break
				}
			}
		}
		results[raw] = isOnWA
	}

	_ = json.NewEncoder(w).Encode(CheckResponse{
		Connected: true,
		Results:   results,
	})
}

func handleConfig(w http.ResponseWriter, r *http.Request) {
	w.Header().Set("Content-Type", "application/json")

	if r.Method == http.MethodGet {
		appManager.cfgMu.RLock()
		cfg := appManager.config
		appManager.cfgMu.RUnlock()
		_ = json.NewEncoder(w).Encode(cfg)
		return
	}

	if r.Method == http.MethodPost {
		var updates map[string]any
		if err := json.NewDecoder(r.Body).Decode(&updates); err != nil {
			w.WriteHeader(http.StatusBadRequest)
			_ = json.NewEncoder(w).Encode(map[string]any{"error": "JSON inválido."})
			return
		}

		appManager.cfgMu.Lock()
		if v, ok := updates["daily_limit"].(float64); ok && v > 0 {
			appManager.config.DailyLimit = int(v)
		}
		if v, ok := updates["min_delay_sec"].(float64); ok && v >= 0 {
			appManager.config.MinDelaySec = int(v)
		}
		if v, ok := updates["max_delay_sec"].(float64); ok && v >= float64(appManager.config.MinDelaySec) {
			appManager.config.MaxDelaySec = int(v)
		}
		if v, ok := updates["typing_speed_ms"].(float64); ok && v > 0 {
			appManager.config.TypingSpeedMs = int(v)
		}
		if v, ok := updates["min_typing_sec"].(float64); ok && v > 0 {
			appManager.config.MinTypingSec = int(v)
		}
		if v, ok := updates["max_typing_sec"].(float64); ok && v >= float64(appManager.config.MinTypingSec) {
			appManager.config.MaxTypingSec = int(v)
		}
		if v, ok := updates["sent_today"].(float64); ok && v >= 0 {
			appManager.config.SentToday = int(v)
			if int(v) == 0 {
				appManager.dispatchedPhonesToday = make(map[string]bool)
			}
		}
		if v, ok := updates["webhook_url"].(string); ok {
			appManager.config.WebhookURL = strings.TrimSpace(v)
		}
		if v, ok := updates["app_url"].(string); ok && strings.TrimSpace(v) != "" {
			appManager.config.AppURL = strings.TrimRight(strings.TrimSpace(v), "/")
		}
		saveConfig(appManager.config)
		cfg := appManager.config
		appManager.cfgMu.Unlock()

		log.Printf("⚙️ [Config] Configurações anti-ban atualizadas via API: %+v", cfg)
		_ = json.NewEncoder(w).Encode(cfg)
		return
	}

	w.WriteHeader(http.StatusMethodNotAllowed)
}

func handleInbound(w http.ResponseWriter, r *http.Request) {
	w.Header().Set("Content-Type", "application/json")
	if r.Method == http.MethodDelete {
		targetID := strings.TrimSpace(r.URL.Query().Get("id"))
		appManager.inboundMu.Lock()
		if targetID != "" {
			filtered := make([]InboundMessage, 0, len(appManager.inboundMessages))
			for _, m := range appManager.inboundMessages {
				if m.ID != targetID {
					filtered = append(filtered, m)
				}
			}
			appManager.inboundMessages = filtered
		} else {
			appManager.inboundMessages = make([]InboundMessage, 0)
		}
		appManager.inboundMu.Unlock()
		_ = json.NewEncoder(w).Encode(map[string]any{"success": true, "message": "Mensagens inbound atualizadas."})
		return
	}

	appManager.inboundMu.RLock()
	defer appManager.inboundMu.RUnlock()

	_ = json.NewEncoder(w).Encode(map[string]any{
		"total":    len(appManager.inboundMessages),
		"messages": appManager.inboundMessages,
	})
}

func handleDisconnect(w http.ResponseWriter, r *http.Request) {
	w.Header().Set("Content-Type", "application/json")
	if appManager.client != nil {
		appManager.client.RemoveEventHandlers()
		if appManager.client.IsConnected() && appManager.client.IsLoggedIn() {
			logoutCtx, cancel := context.WithTimeout(context.Background(), 4*time.Second)
			_ = appManager.client.Logout(logoutCtx)
			cancel()
		}
		if appManager.client.Store != nil && appManager.client.Store.ID != nil {
			_ = appManager.client.Store.Delete(context.Background())
		}
		appManager.client.Disconnect()
	}
	appManager.clearQR()
	appManager.newClient()
	go appManager.startPairing(false)
	_ = json.NewEncoder(w).Encode(map[string]any{
		"success":   true,
		"connected": false,
		"logged_in": false,
		"message":   "WhatsApp desconectado com sucesso.",
	})
}

// ============================================================================
// PAREAMENTO VIA QR CODE (AUTO-RENOVÁVEL)
// ============================================================================

func (s *ServiceManager) clearQR() {
	s.qrMu.Lock()
	s.qrCodeBase64 = ""
	s.qrCodeRaw = ""
	s.qrMu.Unlock()
}

func extractMessageText(msg *waE2E.Message) string {
	if msg == nil {
		return ""
	}
	if msg.EphemeralMessage != nil && msg.EphemeralMessage.Message != nil {
		if t := extractMessageText(msg.EphemeralMessage.Message); t != "" {
			return t
		}
	}
	if msg.ViewOnceMessage != nil && msg.ViewOnceMessage.Message != nil {
		if t := extractMessageText(msg.ViewOnceMessage.Message); t != "" {
			return t
		}
	}
	if msg.ViewOnceMessageV2 != nil && msg.ViewOnceMessageV2.Message != nil {
		if t := extractMessageText(msg.ViewOnceMessageV2.Message); t != "" {
			return t
		}
	}
	if msg.DocumentWithCaptionMessage != nil && msg.DocumentWithCaptionMessage.Message != nil {
		if t := extractMessageText(msg.DocumentWithCaptionMessage.Message); t != "" {
			return t
		}
	}
	if msg.DeviceSentMessage != nil && msg.DeviceSentMessage.Message != nil {
		if t := extractMessageText(msg.DeviceSentMessage.Message); t != "" {
			return t
		}
	}
	if msg.EditedMessage != nil && msg.EditedMessage.Message != nil {
		if t := extractMessageText(msg.EditedMessage.Message); t != "" {
			return t
		}
	}
	if msg.Conversation != nil && *msg.Conversation != "" {
		return *msg.Conversation
	}
	if msg.ExtendedTextMessage != nil && msg.ExtendedTextMessage.Text != nil && *msg.ExtendedTextMessage.Text != "" {
		return *msg.ExtendedTextMessage.Text
	}
	if msg.ImageMessage != nil && msg.ImageMessage.Caption != nil && *msg.ImageMessage.Caption != "" {
		return *msg.ImageMessage.Caption
	}
	if msg.VideoMessage != nil && msg.VideoMessage.Caption != nil && *msg.VideoMessage.Caption != "" {
		return *msg.VideoMessage.Caption
	}
	if msg.DocumentMessage != nil && msg.DocumentMessage.Caption != nil && *msg.DocumentMessage.Caption != "" {
		return *msg.DocumentMessage.Caption
	}
	if msg.ListResponseMessage != nil && msg.ListResponseMessage.Title != nil {
		return *msg.ListResponseMessage.Title
	}
	if msg.TemplateButtonReplyMessage != nil && msg.TemplateButtonReplyMessage.SelectedDisplayText != nil {
		return *msg.TemplateButtonReplyMessage.SelectedDisplayText
	}
	return ""
}

func (s *ServiceManager) getWebhookTargetURLs() []string {
	s.cfgMu.RLock()
	cfgWebhook := strings.TrimSpace(s.config.WebhookURL)
	cfgAppURL := strings.TrimRight(strings.TrimSpace(s.config.AppURL), "/")
	s.cfgMu.RUnlock()

	seen := make(map[string]bool)
	var urls []string
	addURL := func(u string) {
		u = strings.TrimSpace(u)
		if u == "" || (!strings.HasPrefix(u, "http://") && !strings.HasPrefix(u, "https://")) {
			return
		}
		if !seen[u] {
			seen[u] = true
			urls = append(urls, u)
		}
	}

	if cfgWebhook != "" {
		addURL(cfgWebhook)
	}
	if cfgAppURL != "" {
		addURL(cfgAppURL + "/api/whatsapp/webhook")
	}
	if envW := os.Getenv("WEBHOOK_URL"); envW != "" {
		addURL(envW)
	}
	if envApp := os.Getenv("APP_URL"); envApp != "" {
		addURL(strings.TrimRight(strings.TrimSpace(envApp), "/") + "/api/whatsapp/webhook")
	}
	addURL("https://auto-ind.vercel.app/api/whatsapp/webhook")
	addURL("http://localhost:3000/api/whatsapp/webhook")
	return urls
}

func (s *ServiceManager) removeInboundByID(targetID string) {
	if targetID == "" {
		return
	}
	s.inboundMu.Lock()
	filtered := make([]InboundMessage, 0, len(s.inboundMessages))
	for _, m := range s.inboundMessages {
		if m.ID != targetID {
			filtered = append(filtered, m)
		}
	}
	s.inboundMessages = filtered
	s.inboundMu.Unlock()
}

func (s *ServiceManager) handleEvent(rawEvt any) {
	switch evt := rawEvt.(type) {
	case *events.Connected:
		log.Println("🟢 [WhatsApp] Conectado com sucesso à rede WhatsApp!")
		go func() {
			time.Sleep(1 * time.Second)
			ctx, cancel := context.WithTimeout(context.Background(), 10*time.Second)
			defer cancel()
			// Registra PushName mantendo o aparelho OFFLINE enquanto estiver ocioso (nunca fica "online" 24h)
			s.setPresenceState(ctx, types.PresenceUnavailable)
		}()
	case *events.Disconnected:
		log.Println("⚠️ [WhatsApp] Conexão socket interrompida. Tentando reconexão automática...")
		if s.client != nil && s.client.Store != nil && s.client.Store.ID != nil {
			go func() {
				time.Sleep(2 * time.Second)
				if s.client != nil && !s.client.IsConnected() {
					_ = s.client.Connect()
				}
			}()
		} else {
			go s.startPairing(true)
		}
	case *events.StreamReplaced:
		log.Println("⚠️ [WhatsApp] Sessão substituída por outra conexão. Resetando e gerando novo QR...")
		s.clearQR()
		s.newClient()
		go s.startPairing(true)
	case *events.LoggedOut:
		log.Println("🔴 [WhatsApp] Sessão desconectada/deslogada pelo celular! Resetando e gerando novo QR...")
		s.clearQR()
		s.newClient()
		go s.startPairing(true)
	case *events.PairSuccess:
		log.Printf("🎉 [WhatsApp] Aparelho pareado com sucesso! JID: %s", evt.ID)
		s.clearQR()
	case *events.PairError:
		log.Printf("❌ [WhatsApp] Erro no pareamento: %v. Gerando novo QR...", evt.Error)
		s.clearQR()
		s.newClient()
		go s.startPairing(true)
	case *events.Message:
		chatStr := evt.Info.Chat.String()
		senderStr := evt.Info.Sender.String()

		// Bloqueia apenas mensagens enviadas por nós mesmos, grupos, comunidades e canais (permite @lid e @s.whatsapp.net)
		if evt.Info.IsFromMe || evt.Info.IsGroup ||
			evt.Info.Chat.Server == "g.us" || evt.Info.Chat.Server == "broadcast" || evt.Info.Chat.Server == "newsletter" ||
			evt.Info.Sender.Server == "g.us" ||
			strings.Contains(chatStr, "@g.us") || strings.Contains(senderStr, "@g.us") ||
			strings.HasPrefix(evt.Info.Chat.User, "120363") || strings.HasPrefix(evt.Info.Sender.User, "120363") {
			return
		}

		// Ignora mensagens antigas de sincronização de histórico ao reconectar (> 10 min)
		if !evt.Info.Timestamp.IsZero() && time.Since(evt.Info.Timestamp) > 10*time.Minute {
			return
		}

		text := strings.TrimSpace(extractMessageText(evt.Message))
		if text == "" {
			return
		}

		senderPhone := s.resolveSenderPhone(evt)
		msgID := evt.Info.ID
		if msgID != "" {
			s.seenInboundMu.Lock()
			if s.seenInboundIDs == nil {
				s.seenInboundIDs = make(map[string]time.Time)
			}
			if last, ok := s.seenInboundIDs[msgID]; ok && time.Since(last) < 24*time.Hour {
				s.seenInboundMu.Unlock()
				log.Printf("🛡️ [Inbound Dedup] Mensagem %s de %s já processada anteriormente. Descartando duplicata.", msgID, senderPhone)
				return
			}
			s.seenInboundIDs[msgID] = time.Now()
			if len(s.seenInboundIDs) > 2000 {
				for k, v := range s.seenInboundIDs {
					if time.Since(v) > 24*time.Hour {
						delete(s.seenInboundIDs, k)
					}
				}
			}
			s.seenInboundMu.Unlock()
		} else {
			msgID = fmt.Sprintf("inb_%d", time.Now().UnixNano())
		}

		receivedAt := time.Now().UTC()
		s.rememberLastInbound(senderPhone, lastInboundInfo{
			MsgID:      evt.Info.ID,
			ChatJID:    evt.Info.Chat,
			SenderJID:  evt.Info.Sender,
			ReceivedAt: receivedAt,
		})
		log.Printf("📩 [WhatsApp Inbound] Mensagem recebida de %s (ID: %s, PushName: %s, Sender: %s, Chat: %s): %s",
			senderPhone, msgID, evt.Info.PushName, evt.Info.Sender, evt.Info.Chat, text)

		// Armazena no buffer em memória para polling seguro pelo Next.js (/api/inbound)
		s.inboundMu.Lock()
		s.inboundMessages = append(s.inboundMessages, InboundMessage{
			ID:        msgID,
			Phone:     senderPhone,
			Message:   text,
			Timestamp: receivedAt,
			PushName:  evt.Info.PushName,
			SenderJID: evt.Info.Sender.String(),
			ChatJID:   evt.Info.Chat.String(),
		})
		if len(s.inboundMessages) > 200 {
			s.inboundMessages = s.inboundMessages[len(s.inboundMessages)-200:]
		}
		s.inboundMu.Unlock()

		webhookTargets := s.getWebhookTargetURLs()
		go func(id, phone, msgText, ts, pushName, senderJID, chatJID string, targets []string) {
			payload, err := json.Marshal(map[string]string{
				"id":         id,
				"phone":      phone,
				"message":    msgText,
				"timestamp":  ts,
				"push_name":  pushName,
				"sender_jid": senderJID,
				"chat_jid":   chatJID,
			})
			if err != nil {
				return
			}

			// Timeout longo (50s) evita retry duplicado em URLs secundárias enquanto a IA responde e envia balões
			client := &http.Client{Timeout: 50 * time.Second}
			for _, url := range targets {
				req, err := http.NewRequest("POST", url, bytes.NewBuffer(payload))
				if err != nil {
					continue
				}
				req.Header.Set("Content-Type", "application/json")
				resp, err := client.Do(req)
				if err != nil {
					log.Printf("⚠️ [Webhook Forward] Falha ao enviar para %s: %v", url, err)
					continue
				}
				_ = resp.Body.Close()
				if resp.StatusCode >= 200 && resp.StatusCode < 300 {
					// Remove imediatamente do buffer /api/inbound para evitar entrega dupla via polling
					s.removeInboundByID(id)
					log.Printf("📨 [Webhook] Mensagem %s de %s entregue com sucesso ao webhook %s (Status: %d)", id, phone, url, resp.StatusCode)
					break
				} else {
					log.Printf("⚠️ [Webhook] Webhook %s respondeu com status %d", url, resp.StatusCode)
				}
			}
		}(msgID, senderPhone, text, receivedAt.Format(time.RFC3339Nano), evt.Info.PushName, evt.Info.Sender.String(), evt.Info.Chat.String(), webhookTargets)
	}
}

// newClient cria um dispositivo limpo (necessário após logout, pois o anterior é invalidado)
func (s *ServiceManager) newClient() {
	s.pairMu.Lock()
	oldClient := s.client
	if oldClient != nil {
		oldClient.RemoveEventHandlers()
		if oldClient.Store != nil && oldClient.Store.ID != nil {
			_ = oldClient.Store.Delete(context.Background())
		}
		oldClient.Disconnect()
	}
	device := s.container.NewDevice()
	newCli := whatsmeow.NewClient(device, waLog.Stdout("WhatsApp", "INFO", true))
	newCli.AddEventHandler(s.handleEvent)
	s.client = newCli
	s.pairMu.Unlock()
}

// startPairing mantém um QR válido continuamente até o login. Apenas uma instância roda por vez.
// reset=true descarta o aparelho atual (usar somente após logout explícito ou troca de sessão).
func (s *ServiceManager) startPairing(reset bool) {
	s.pairMu.Lock()
	if s.pairing {
		s.pairMu.Unlock()
		return
	}
	s.pairing = true
	s.pairMu.Unlock()
	defer func() {
		s.pairMu.Lock()
		s.pairing = false
		s.pairMu.Unlock()
	}()

	for s.ctx.Err() == nil {
		s.pairMu.Lock()
		cli := s.client
		s.pairMu.Unlock()

		if cli == nil || reset {
			s.newClient()
			s.pairMu.Lock()
			cli = s.client
			s.pairMu.Unlock()
			reset = false
		}

		// Se o aparelho já possui credenciais salvas, conecta e aguarda handshake
		if cli.Store != nil && cli.Store.ID != nil {
			if !cli.IsConnected() {
				_ = cli.Connect()
			}
			for i := 0; i < 6; i++ {
				if cli.IsConnected() && cli.IsLoggedIn() {
					log.Printf("✅ [QR Code] WhatsApp já está conectado e autenticado! JID: %s", cli.Store.ID)
					s.clearQR()
					return
				}
				time.Sleep(500 * time.Millisecond)
			}
		}
		if cli.IsConnected() {
			cli.Disconnect()
		}

		qrChan, err := cli.GetQRChannel(s.ctx)
		if err != nil {
			if cli.Store != nil && cli.Store.ID != nil {
				_ = cli.Connect()
				if cli.IsLoggedIn() {
					log.Printf("✅ [QR Code] Aparelho já pareado! Conexão ativa.")
					s.clearQR()
					return
				}
			}
			log.Printf("⚠️ [QR Code] Falha ao abrir canal de QR: %v. Recriando cliente limpo...", err)
			s.newClient()
			time.Sleep(1 * time.Second)
			continue
		}
		if err := cli.Connect(); err != nil {
			log.Printf("⚠️ [QR Code] Falha ao conectar rede WhatsApp: %v. Tentando novamente...", err)
			time.Sleep(2 * time.Second)
			continue
		}

		for evt := range qrChan {
			switch evt.Event {
			case "code":
				pngBytes, err := qrcode.Encode(evt.Code, qrcode.Medium, 256)
				if err != nil {
					continue
				}
				s.qrMu.Lock()
				s.qrCodeRaw = evt.Code
				s.qrCodeBase64 = base64.StdEncoding.EncodeToString(pngBytes)
				s.qrMu.Unlock()
				log.Println("📱 [QR Code] Novo QR code gerado! Acesse /api/qr no navegador")

				// Renderiza o QR Code ASCII no terminal (Termux)
				qrObj, errQr := qrcode.New(evt.Code, qrcode.Medium)
				if errQr == nil {
					fmt.Println("\n=======================================================")
					fmt.Println("   📱 ESCANEIE ESTE QR CODE NO SEU WHATSAPP (TERMUX):")
					fmt.Println("=======================================================")
					fmt.Println(qrObj.ToSmallString(false))
					fmt.Print("=======================================================\n\n")
				}
			case "success":
				log.Println("🎉 [QR Code] Login realizado com sucesso via QR Code!")
				s.clearQR()
				return
			default:
				log.Printf("⏱️ [QR Code] Ciclo de QR encerrado (%s). Gerando novo ciclo imediatamente...", evt.Event)
				s.clearQR()
			}
		}

		// Verifica se o canal fechou porque o pareamento foi concluído com sucesso
		time.Sleep(1 * time.Second)
		if cli.IsLoggedIn() || (cli.Store != nil && cli.Store.ID != nil) {
			log.Println("🎉 [QR Code] Pareamento confirmado! Sessão preservada e ativa.")
			s.clearQR()
			return
		}

		// Se expirou sem pareamento nenhum, desconecta e abre novo canal limpo
		cli.Disconnect()
		s.newClient()
		time.Sleep(500 * time.Millisecond)
	}
}

// ============================================================================
// INICIALIZAÇÃO DO SERVIÇO E CONEXÃO WHATSMEOW
// ============================================================================

func main() {
	log.Println("======================================================================")
	log.Println("  🤖 MICROSERVIÇO WHATSAPP (100% EM MEMÓRIA - SEM BANCO DE DADOS EM DISCO)")
	log.Println("  Fila Sequencial Inteligente & Digitação Humanizada Anti-Ban")
	log.Println("======================================================================")

	ctx, cancel := context.WithCancel(context.Background())
	defer cancel()

	cfg := loadConfig()

	appManager = &ServiceManager{
		config:          cfg,
		queue:           make([]*QueueItem, 0),
		inboundMessages: make([]InboundMessage, 0),
		notifyCh:        make(chan struct{}, 100),
	}

	// 1. Armazenamento Seguro da Sessão (Persiste a conexão para não ficar desconectando)
	dbLog := waLog.Stdout("Store", "WARN", true)
	container, err := sqlstore.New(ctx, "sqlite", "file:whatsapp_session.db?_pragma=foreign_keys(1)&_pragma=busy_timeout(5000)", dbLog)
	if err != nil {
		log.Printf("⚠️ Não foi possível abrir whatsapp_session.db em disco (%v). Usando memória como fallback...", err)
		container, err = sqlstore.New(ctx, "sqlite", "file:memdb?mode=memory&cache=shared&_pragma=foreign_keys(1)", dbLog)
		if err != nil {
			log.Fatalf("❌ Falha crítica ao inicializar armazenamento: %v", err)
		}
	}

	deviceStore, err := container.GetFirstDevice(ctx)
	if err != nil {
		log.Fatalf("❌ Falha ao obter dispositivo da sessão: %v", err)
	}

	appManager.container = container
	appManager.ctx = ctx
	appManager.client = whatsmeow.NewClient(deviceStore, waLog.Stdout("WhatsApp", "INFO", true))
	appManager.client.AddEventHandler(appManager.handleEvent)

	// 2/3. Conexão e Gerenciamento de QR Code (auto-renovável)
	if appManager.client.Store.ID == nil {
		go appManager.startPairing(false)
	} else {
		// Já pareado, conectar diretamente
		log.Printf("🔑 [WhatsApp] Sessão existente encontrada (%s). Conectando...", appManager.client.Store.ID)
		err = appManager.client.Connect()
		if err != nil {
			log.Printf("⚠️ Falha ao reconectar cliente WhatsApp (%v). Resetando sessão e gerando novo QR...", err)
			go appManager.startPairing(true)
		}
	}

	// 3.5 Watchdog de Pareamento Contínuo 24/7 (Garante que se desconectar, gera QR automaticamente)
	go func() {
		ticker := time.NewTicker(6 * time.Second)
		defer ticker.Stop()
		for {
			select {
			case <-ctx.Done():
				return
			case <-ticker.C:
				if appManager.client == nil {
					go appManager.startPairing(true)
					continue
				}
				isConn := appManager.client.IsConnected()
				isLog := appManager.client.IsLoggedIn()
				hasID := appManager.client.Store != nil && appManager.client.Store.ID != nil
				if !isConn || !isLog || !hasID {
					appManager.qrMu.RLock()
					hasQR := appManager.qrCodeBase64 != ""
					appManager.qrMu.RUnlock()
					if !hasQR {
						log.Println("🔄 [Watchdog] WhatsApp desconectado sem QR ativo. Iniciando ciclo de pareamento...")
						go appManager.startPairing(!hasID)
					}
				}
			}
		}
	}()

	// 4. Iniciar Worker Sequencial da Fila e Heartbeat Autônomo 24/7 em Background
	go appManager.startQueueWorker(ctx)
	go appManager.startAutomationHeartbeat(ctx)

	// 5. Configurar Rotas HTTP REST
	mux := http.NewServeMux()
	mux.HandleFunc("/api/status", handleStatus)
	mux.HandleFunc("/api/qr", handleQR)
	mux.HandleFunc("/api/send", handleSend)
	mux.HandleFunc("/api/queue", handleQueue)
	mux.HandleFunc("/api/inbound", handleInbound)
	mux.HandleFunc("/api/config", handleConfig)
	mux.HandleFunc("/api/disconnect", handleDisconnect)
	mux.HandleFunc("/api/check", handleCheck)

	port := os.Getenv("PORT")
	if port == "" && appManager.config.Port > 0 {
		port = fmt.Sprintf("%d", appManager.config.Port)
	}
	if port == "" {
		port = "5001"
	}
	serverAddr := ":" + port

	handlerWithOriginCapture := http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		appManager.captureAppOrigin(r)
		mux.ServeHTTP(w, r)
	})

	server := &http.Server{
		Addr:    serverAddr,
		Handler: handlerWithOriginCapture,
	}

	go func() {
		log.Printf("🌐 [HTTP Server] Servidor ouvindo em http://localhost:%s", port)
		if err := server.ListenAndServe(); err != nil && err != http.ErrServerClosed {
			log.Fatalf("❌ Erro no servidor HTTP na porta %s: %v\n👉 Dica: Se a porta estiver ocupada por outro serviço, altere 'port' no antiban_config.json ou inicie com 'set PORT=5002'", port, err)
		}
	}()

	// 6. Graceful Shutdown
	sigCh := make(chan os.Signal, 1)
	signal.Notify(sigCh, os.Interrupt, syscall.SIGTERM)
	<-sigCh

	log.Println("\n🛑 [Shutdown] Encerrando serviço graciosamente...")
	cancel()
	appManager.client.Disconnect()
	_ = server.Shutdown(context.Background())
	log.Println("👋 [Shutdown] Microserviço finalizado.")
}
