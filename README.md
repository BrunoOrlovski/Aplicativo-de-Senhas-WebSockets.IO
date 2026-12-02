# Sistema de Gestão de Filas e Chamada em Tempo Real (WebSockets.IO)

Aplicação web *full-stack* para gestão presencial de filas, autoatendimento em totem touch, painel multimídia para Smart TV com voz neural e monitoramento gerencial de SLA em tempo real. Projetada para operação em rede local (LAN) com latência ultrabaixa via **WebSockets (`Socket.IO`)** e persistência embarcada em **SQLite (`WAL`)**.

---

## Resumo do Projeto

O projeto resolve a orquestração completa do fluxo de atendimento presencial em lojas, clínicas, centrais de relacionamento e recepções corporativas sem depender de serviços externos em nuvem ou hardware proprietário:

1. **Autoatendimento Humanizado:** Em vez de senhas apenas numéricas e impessoais, o cliente pode se identificar no totem (ou optar pelo fluxo rápido de *Cliente Novo / Sem Cadastro* com teclado virtual integrado na tela), escolhendo o tipo de atendimento (Convencional ou Preferencial por Lei) e o setor desejado.
2. **Sincronização Instantânea Multi-Tela:** Toda ação executada na recepção ou nos guichês é transmitida em milissegundos via canal bidirecional **WebSockets (`Socket.IO`)** para todos os terminais conectados (atendentes, TVs e wallboards gerenciais), eliminando *polling* HTTP e atrasos de atualização.
3. **Painel de TV Corporativo com Voz Neural:** A tela da recepção combina reprodução contínua de vídeos/mídias institucionais com histórico de chamadas, alerta visual de destaque e locução automática em português brasileiro (`pt-BR`) anunciando o nome do cliente e o guichê correspondente.
4. **Governança Operacional e SLA ao Vivo:** O dashboard acompanha cronômetros segundo a segundo de espera e atendimento em todos os setores, classificando automaticamente gargalos por faixas de SLA e permitindo exportação analítica para CSV.

---

## Módulos da Aplicação

| Rota | Módulo | Descrição Principal |
| :--- | :--- | :--- |
| `/` | **Estação do Atendente** | Fila ao vivo filtrável por setor, seleção rápida de guichê, chamada automática respeitando prioridade legal + ordem de chegada, rechamada sonora na TV e encerramento/ausência. |
| `/totem` | **Totem da Recepção** | Interface *touch-first* em tela cheia com teclado numérico, busca cadastral local/API, opção *Cliente Novo / Sem Cadastro* com teclado QWERTY virtual na tela e confirmação visual. |
| `/tv` | **Painel Smart TV** | Layout widescreen com player de vídeos em loop (alternância automática entre mídias), lista de últimas chamadas, barra inferior de chamada ativa e síntese de voz neural. |
| `/dashboard` | **Wallboard & Gestão** | Painel em tempo real por setor com alertas visuais de SLA (`≤ 5 min` normal, `5–10 min` atenção, `> 10 min` crítico), KPIs diários, exportação CSV e configurações administrativas. |

---

## Arquitetura e Stack Tecnológica

- **Frontend:** React 18, TypeScript, Vite, React Router v6, Tailwind CSS e Lucide Icons.
- **Backend:** Node.js 22 + Express (API REST para uploads/ações administrativas e servidor estático em produção).
- **Tempo Real:** **Socket.IO** (`server` e `client`) mantendo o estado sincronizado (`state:sync`) e disparando eventos instantâneos de chamada (`ticket:called`) para alertas visuais e sonoros na TV.
- **Banco de Dados:** **SQLite nativo (`node:sqlite`)** configurado em modo `WAL` (*Write-Ahead Logging*), garantindo transações `ACID` rápidas em arquivo único local sem sobrecarga de SGBDs externos.
- **Síntese de Voz (TTS):** Geração de áudio neural `pt-BR` no backend (`msedge-tts`) com fallback nativo via *Web Speech API* no navegador.
- **Infraestrutura:** Containerização pronta com **Docker** e **Docker Compose** (`node:22-alpine`), com persistência isolada via volume `./data:/app/data`.

---

## Privacidade, Ética e Conformidade com a LGPD

Este repositório foi estruturado seguindo princípios de **Privacy by Design** e arquitetura *white-label*:

- **Zero Dados Pessoais no Código:** Nenhuma base de clientes, CPF real, nome pessoal, mídia interna ou credencial corporativa é armazenada ou rastreada pelo Git (`.gitignore` bloqueia integralmente `data/`, arquivos `.db`, `.csv`, `.xlsx`, `.mp4` e `.env`).
- **Processamento 100% Local (On-Premises):** Os dados operacionais permanecem restritos ao servidor local da organização dentro do diretório ignorado `./data`, sob controle exclusivo do controlador de dados.
- **Identidade Visual Configurável:** Nome da unidade, logotipo, mídias da TV, setores e guichês são parametrizados dinamicamente pela interface administrativa em tempo de execução, sem marcas proprietárias fixas no código-fonte.

---

## Como Executar o Projeto

### Opção 1: Via Docker Compose (Recomendado para Produção)

Certifique-se de ter o **Docker** instalado e execute na raiz do projeto:

```bash
docker compose up -d --build
```

A aplicação ficará disponível em `http://localhost:3000` (ou pelo endereço IP da máquina na rede local para acesso dos tablets, TVs e estações de trabalho). Os dados persistentes e mídias enviadas ficarão salvos automaticamente na pasta local `./data`.

### Opção 2: Execução Local com Node.js (Desenvolvimento)

**Pré-requisito:** Node.js **v22.5+** (necessário para o módulo nativo `node:sqlite`).

```bash
# 1. Instalar dependências
npm install

# 2. Iniciar ambiente de desenvolvimento (Backend + Vite HMR)
npm run dev

# Ou compilar e iniciar em modo de produção na porta 3000:
npm run prod
```

---

## Estrutura de Diretórios

```text
├── public/                 # Manifesto PWA e ativos estáticos públicos neutros
├── server/
│   ├── index.ts            # Servidor HTTP Express + Orquestrador WebSockets (Socket.IO)
│   ├── db.ts               # Camada de persistência SQLite (WAL), filas e métricas
│   ├── erp.ts              # Adaptador opcional para consulta cadastral (local ou API HTTP)
│   └── tts.ts              # Serviço de síntese de voz neural em português
├── src/
│   ├── components/         # Componentes reutilizáveis (Modal Administrativo, BrandLogo)
│   ├── lib/                # Cliente Socket.IO, sintetizador de áudio/chime e paleta visual
│   ├── pages/              # Telas principais (Attendant, Totem, TV e Dashboard)
│   └── shared/             # Tipagens TypeScript compartilhadas e utilitários de validação
├── Dockerfile              # Build multi-stage otimizado (Node 22 Alpine)
└── docker-compose.yml      # Orquestração do container e volume persistente ./data
```
