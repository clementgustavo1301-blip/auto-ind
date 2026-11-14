# Evolução da IA SDR (Aprendizado Contínuo) & Mineração Adaptativa (Sal + Gustavo)

## Goal
Aprimorar a IA que responde no WhatsApp com memória evolutiva que aprende a cada cliente atendido (conversões, objeções e estilo humano) e tornar a mineração de leads auto-aprimorável tanto para o perfil Sal Industrial (Sérgio) quanto para o perfil Tech Studio (Gustavo).

## Tasks
- [x] Task 1: Criar o motor de aprendizado contínuo e inteligência de mineração (`src/lib/aiLearning.ts`) com persistência resiliente no Supabase e memória -> Verify: Exporta funções de registro de aprendizado por cliente, estilo humano, ranking adaptativo de segmentos/cidades e expansão inteligente de queries.
- [x] Task 2: Evoluir `src/lib/aiSdr.ts` com debounce/agrupamento de mensagens seguidas, injeção de Few-Shot Learning (exemplos reais que converteram + estilo do operador humano) no LLM e heurística contextual multi-estágio por nicho -> Verify: IA não repete mensagens genéricas, adapta argumentos ao segmento do lead e aprende a cada interação.
- [x] Task 3: Conectar aprendizado automático do operador humano em `src/app/api/automation/messages/route.ts` e criar rota `/api/automation/learning/route.ts` -> Verify: Quando o humano envia mensagem manual ou quando um lead qualifica/desqualifica, o cérebro da IA absorve o padrão.
- [x] Task 4: Aprimorar a mineração de leads do Sal (`src/lib/industryScraper.ts`, `src/lib/industryScoring.ts`) e do Gustavo (`src/lib/outscraper.ts`, `src/lib/scraper.ts`, `src/app/api/leads/route.ts`, `src/lib/automation.ts`) com expansão adaptativa de termos, scoring evolutivo por taxa de conversão real e rotação anti-exaustão -> Verify: Buscas priorizam nichos/cidades que mais convertem, expandem sub-nichos automaticamente e filtram leads de alto potencial.
- [x] Task 5: Integrar painel visual de "Cérebro da IA & Inteligência de Mineração" em `src/components/AutomationPanel.tsx` e `src/app/api/automation/status/route.ts` -> Verify: Painel exibe evolução do aprendizado, lições aprendidas, performance por segmento e permite ensinar novas diretrizes.
- [x] Task 6: Executar validação de tipos (`npx tsc --noEmit`) -> Verify: Zero erros de compilação ou tipagem.

## Done When
- [x] A IA responde de forma contextual e natural no WhatsApp, aprende automaticamente com cada cliente atendido (e com o operador humano) e a mineração do Sal e do Gustavo evolui continuamente priorizando as melhores oportunidades.
