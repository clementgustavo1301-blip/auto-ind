# LeadCore — Redesign UI/UX Industrial Suíço Limpo

## 🎨 Design Commitment
- **Estilo:** Industrial Suíço Limpo (Precisão Arquitetônica, bordas finas 1–2px, cantos nítidos `0px–2px`, alta legibilidade de dados).
- **Paleta (60-30-10 — Zero Roxo, Zero Azul Fintech, Zero Magenta):**
  - 60% Fundo/Superfícies: `#F5F5F3` (Paper Canvas) + `#FFFFFF` (Cards) + `#F0F0EC` (Inset).
  - 30% Estrutura/Tipografia: `#111113` (Swiss Ink) + `#52525B` (Graphite) + `#E4E4E7` / `#D4D4D8` (Hairlines 1px).
  - 10% Sinais Semânticos: `#D9F500` (Acid Lime Signature), `#16A34A` / `#25D366` (WhatsApp/Sucesso), `#D97706` (Qualificação/Alerta), `#DC2626` (Erro/Sem Site).
- **Tipografia:** `Geist Sans` (títulos tight tracking) + `Geist Mono` (`tabular-nums` para telefones, CNPJs, métricas, scores e contadores).
- **Navegação:** Header compacto + barra de telemetria global + 4 abas diretas (`Locais`, `Indústrias`, `Campanha WPP`, `Piloto Automático IA`).

## Escopo de Melhorias
1. **Infraestrutura Global:** `globals.css` (tokens suíços + `@keyframes swiss-shimmer` + `prefers-reduced-motion`), `FeedbackProvider` (Toasts + Confirm Modal substituindo todos os `alert()`/`confirm()`), `CopyButton` (cópia 1-clique).
2. **Shell Principal (`page.tsx`):** Header compacto, telemetria viva (WhatsApp + Robô IA), 4 abas acessíveis (`tablist`, teclado, Framer Motion `layoutId`), bottom nav mobile de 4 abas, filtros rápidos nos resultados e skeletons animados.
3. **Aba Locais (`SearchPanel`, `LeadCard`, `ExportPDF`):** Atalhos de nicho, barra limpa de busca, telefone visível com cópia 1-clique, filtros nos resultados, sem acento magenta.
4. **Aba Indústrias (`SearchPanelIndustries`, `IndustrialLeadCard`, `ExportIndustrialPDF`):** Presets setoriais, busca instantânea dentro de Segmentos/Aplicações, exposição de Tipos de Sal, barra visual de `Industry Score`, cópia de CNPJ/WhatsApp e filtro por potencial.
5. **Aba Campanha WPP (`WhatsAppCampaignPanel`, `PromoVideoStudio`):** Remoção do aninhamento excessivo de abas, Disparo de Teste Rápido recolhível, sub-abas limpas (`Disparador & Fila`, `Logs na Nuvem`, `Motion Studio`), toasts/modais acessíveis (`Escape`), cópia rápida nos logs.
6. **Aba Piloto Automático IA (`AutomationPanel`):** Unificação visual para o tema Industrial Suíço claro, remoção de botões redundantes, busca instantânea no pipeline, tradução completa de badges de status, botões mobile `>= 44px`, e modal de Configurações organizado em 4 abas internas.
7. **Suporte (`QualifiedLeadNotifier`, `login/page.tsx`):** Alinhamento de bordas, contraste e tipografia ao sistema suíço.
8. **Validação & Push:** `npm run lint`, `npx tsc --noEmit`, `npm run build`, scripts de auditoria UX/A11y e `git push origin main`.
