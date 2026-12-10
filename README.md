# Task-Cost-Split

Aplicativo para organizar atividades em grupo, compartilhar despesas, calcular quem deve pagar a quem e facilitar acertos por **PIX**.

Desenvolvido como projeto de estudos com **React Native + Expo** (Android e Web), **Node.js + Express** e **PostgreSQL + Docker**.

## Funcionalidades

- Cadastro e login de usuários com autenticação JWT.
- Criação, consulta, edição e exclusão de atividades.
- Cadastro, edição e exclusão de participantes, com e-mail opcional.
- Cadastro e gerenciamento de despesas e respectivos participantes.
- Divisão automática dos custos e sugestões de transferências.
- Registro manual de pagamentos parciais ou integrais, histórico e cancelamento de registros.
- Relatórios com filtros e exportação para CSV.
- Chaves PIX por participante (CPF, CNPJ, e-mail, celular e aleatória), com máscaras e validações.
- Geração de **QR Code PIX** e **PIX Copia e Cola** com o valor definido para a transferência.
- Interface disponível no **Android** e na **Web**.

> **Atenção:** o aplicativo não processa transferências nem confirma pagamentos bancários. Gerar um QR Code não quita a dívida. O usuário deve conferir o recebedor e o valor no aplicativo bancário e registrar o acerto manualmente.

## Demonstração do aplicativo

Capturas reais da aplicação em execução no Android e na Web, utilizando dados de demonstração.

### Android

<table>
  <tr>
    <td align="center"><strong>Entrar na conta</strong></td>
    <td align="center"><strong>Criar conta</strong></td>
    <td align="center"><strong>Detalhes da atividade</strong></td>
  </tr>
  <tr>
    <td align="center"><img src="docs/images/android-login.png" alt="Tela de login no Android" width="220" /></td>
    <td align="center"><img src="docs/images/android-cadastro.png" alt="Tela de cadastro de usuário no Android" width="220" /></td>
    <td align="center"><img src="docs/images/android-atividade.png" alt="Atividade com participantes, despesas, divisão e pagamentos no Android" width="220" /></td>
  </tr>
</table>

### Web

**Atividades e acesso ao relatório geral**

<img src="docs/images/web-atividades.png" alt="Tela inicial da Web com atividades cadastradas" width="460" />

<table>
  <tr>
    <td align="center"><strong>Pagamentos e QR Code PIX</strong></td>
    <td align="center"><strong>Relatório geral e filtros</strong></td>
  </tr>
  <tr>
    <td align="center" valign="top"><img src="docs/images/web-pix.png" alt="Tela de pagamentos com QR Code PIX e código Copia e Cola" width="360" /></td>
    <td align="center" valign="top"><img src="docs/images/web-relatorios.png" alt="Relatório geral de atividades, participantes, despesas e pagamentos" width="460" /></td>
  </tr>
</table>

> Os dados exibidos são demonstrativos. Antes de publicar outras capturas, remova informações pessoais, chaves PIX reais e QR Codes que não sejam de teste.

## Tecnologias

| Camada | Tecnologias |
| --- | --- |
| Mobile/Web | React Native, Expo SDK 58, Expo Router, React 19, TypeScript |
| Interface | React Native Gesture Handler, React Native SVG, `react-native-qrcode-svg` |
| Integrações locais | Axios, Expo Clipboard, Expo File System, Expo Sharing |
| API | Node.js, Express, TypeScript, Zod, JWT, bcryptjs |
| Banco de dados | PostgreSQL 17, Docker Compose |

## Estrutura do repositório

```text
task-cost-split/
├── backend/
│   ├── compose.yaml
│   ├── .env.example
│   ├── sql/                 # Scripts 001 a 007, na ordem de criação
│   └── src/server.ts       # API REST
├── mobile/
│   ├── .env.example
│   ├── src/
│   │   ├── app/            # Rotas e telas (Expo Router)
│   │   ├── components/     # Componentes reutilizáveis
│   │   ├── services/       # Comunicação com a API
│   │   ├── types/          # Tipos TypeScript
│   │   └── utils/          # Utilitários, incluindo BR Code PIX
│   └── package.json
├── docs/
│   └── images/             # Seis capturas reais do Android e da Web
├── .gitignore
└── README.md
```

## Pré-requisitos

- Node.js e npm compatíveis com o projeto.
- Docker Desktop ou Docker Engine com Compose.
- Para Android: Android Studio com emulador configurado (ou dispositivo compatível com Expo).
- Para Web: navegador moderno.

## Instalação e execução local

Execute os comandos a partir da **raiz do repositório**, salvo indicação contrária.

### 1. PostgreSQL

```powershell
cd backend
docker compose up -d
docker compose ps
```

A configuração `backend/compose.yaml` disponibiliza o banco PostgreSQL na porta local `5432`.

**Primeira inicialização:** os arquivos `backend/sql/001_init.sql` a `007_participant_pix.sql` são montados em `/docker-entrypoint-initdb.d` e executados automaticamente, em ordem, **somente quando o volume do banco estiver vazio**. Os sete scripts foram executados com sucesso em um banco temporário de teste.

> Não use `docker compose down -v` em um ambiente com dados que deseja preservar: a opção `-v` remove o volume do PostgreSQL.

### 2. API (backend)

Ainda dentro de `backend`:

```powershell
npm ci
Copy-Item .env.example .env
```

Edite `backend/.env` com os valores correspondentes ao seu ambiente. Exemplo **somente para desenvolvimento local**:

```dotenv
PORT=3000
DATABASE_URL=postgres://taskcost:dev_change_this_password@localhost:5432/taskcost
JWT_SECRET=troque_por_um_segredo_aleatorio_com_mais_de_32_caracteres
CORS_ORIGINS=http://localhost:8081
```

A senha mostrada acima é apenas a senha de desenvolvimento definida no `compose.yaml` do repositório. Não reutilize credenciais padrão em produção.

Inicie a API:

```powershell
npm run dev
```

Em outro terminal, teste a rota de saúde:

```powershell
Invoke-RestMethod http://localhost:3000/api/v1/health
```

Resultado esperado: `status: ok`.

### 3. Aplicativo Expo (Android e Web)

Abra outro terminal **a partir da raiz do projeto**:

```powershell
cd mobile
npm ci
Copy-Item .env.example .env
```

O `mobile/.env.example` atual aponta para uma **API remota de testes**:

```dotenv
EXPO_PUBLIC_API_URL=https://expense-split-api-test.onrender.com/api/v1
```

Para usar o **backend local**, ajuste `mobile/.env` conforme o dispositivo:

| Ambiente | Exemplo de URL |
| --- | --- |
| Navegador no mesmo PC | `http://localhost:3000/api/v1` |
| Emulador Android padrão | `http://10.0.2.2:3000/api/v1` |
| Celular físico na rede local | `http://IP_DO_SEU_PC:3000/api/v1` |

A URL do celular físico depende de conectividade, firewall e configuração do servidor. Se a API local não estiver acessível no dispositivo, pode-se utilizar a API remota de testes enquanto estiver disponível. Reinicie o Expo após mudar o `.env`.

Inicie o aplicativo:

```powershell
npx expo start --clear
```

No terminal Expo, pressione `a` para Android ou `w` para Web.

### Comandos de validação

Em `backend`:

```powershell
npm run typecheck
```

Em `mobile`:

```powershell
npx tsc --noEmit
```

## Como usar

1. Cadastre uma conta ou faça login.
2. Crie uma atividade e adicione os participantes.
3. Registre as despesas, informando quem pagou e quais participantes dividem cada gasto.
4. Consulte os saldos e as transferências sugeridas.
5. Para usar PIX, cadastre a chave no participante que receberá o pagamento.
6. Em **Pagamentos e acertos**, selecione uma transferência, informe o valor e gere o QR Code ou copie o código PIX.
7. Após efetuar a transferência no banco, registre manualmente o pagamento no aplicativo.
8. Consulte os relatórios ou exporte os resultados para CSV.

## Testes realizados

Foram testados manualmente no **Android e na Web**: autenticação, atividades, participantes, despesas, divisão de custos, pagamentos, relatórios, chaves PIX e geração de QR Code.

A estrutura SQL também foi validada em uma **base temporária limpa**, com a execução sequencial dos scripts `001` a `007`.

## Segurança e limitações

- Os arquivos `.env` reais não devem ser versionados. Utilize `.env.example` como modelo.
- Chaves PIX podem conter dados pessoais. Evite incluí-las nas capturas de tela públicas.
- O gerador PIX não consulta a titularidade da chave nem confirma a liquidação do pagamento.
- O pagamento é realizado fora do aplicativo e seu registro é manual.
- A API remota apresentada é um ambiente de testes e sua disponibilidade pode variar.

## Repositório

Projeto desenvolvido para fins de estudo e entrega de desafio da Rocketseat.

Código-fonte: [NandoAmadoDev/task-cost-split](https://github.com/NandoAmadoDev/task-cost-split).
