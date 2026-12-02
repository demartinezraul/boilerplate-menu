# ADR MASTER v1.3 — Desafio Técnico Paketa
## API de Gerenciamento de Menus

| Campo | Definição |
|---|---|
| Projeto | Desafio Técnico Paketa |
| Documento | Architecture Decision Record — ADR Master |
| Versão | 1.3 |
| Status | Aceita e implementada (Fases 0 a 4, 6 e 7 concluídas; Fase 5 parcial por decisão, ver seção 34) |
| Linguagem | Node.js 26 LTS + TypeScript 7 |
| Framework HTTP | Express 5 |
| Banco de dados | MongoDB 8.0 (Mongoose 9) |
| Infraestrutura | Docker + Docker Compose |
| Idioma do projeto | Inglês |
| Escopo | Backend REST API |
| Frontend | Fora do escopo |

## Histórico de versões

| Versão | Data | Mudança |
|---|---|---|
| 1.1 | — | Proposta inicial. |
| 1.3.1 | 2026-11-30 | Status das fases da seção 25 e instrução final (seção 30) atualizados após a implementação. |
| 1.3 | 2026-11-30 | `GET /health` implementado (ADR-016); 415 `UNSUPPORTED_MEDIA_TYPE` (§18.2); decisões de CORS, rate limiting e revisão de dependências (ADR-015); avaliação de performance com k6 executada e registrada (§22.4). |
| 1.2.1 | 2026-11-30 | Limite de profundidade remedido no Node 26 (§14.4, achado 6, §31.1, §34.1). |
| 1.2 | 2026-11-29 | Discovery da Fase 0 e `/interrogate` concluídos. Decisões aceitas: ADR-005 (ObjectId), ADR-006 (unicidade global), ADR-009 (exclusão restrita com `childrenCount`), contrato `name`, persistência em `relatedId`, atualização de versões (ADR-019), testes (§21.0). Achados registrados na seção 31. Documento de preparação para entrevista definido como artefato local, não versionado (seção 27.1). Decisões complementares (seção 33), roadmap de evolução com gatilhos (seção 34) e remoção do módulo `user` do boilerplate. |

---

# 1. Objetivo

Este documento estabelece as decisões arquiteturais, técnicas e operacionais para a implementação do desafio técnico da Paketa.

O objetivo é desenvolver uma API para gerenciamento de menus hierárquicos, atendendo integralmente aos requisitos do desafio e adotando práticas de engenharia que demonstrem maturidade técnica.

A solução deverá priorizar:

- Correção funcional.
- Simplicidade arquitetural.
- Organização e separação de responsabilidades.
- Integridade dos dados.
- Eficiência nas operações de leitura e escrita.
- Facilidade de manutenção.
- Testabilidade.
- Segurança proporcional ao escopo.
- Capacidade de evolução.
- Decisões técnicas justificáveis em uma entrevista de nível Senior Software Engineer.

Além de implementar o desafio, queremos construir uma solução que permita explicar e defender cada escolha arquitetural.

**Princípio central:** construir a solução mais simples que resolva corretamente o problema, sem adicionar complexidade antes que exista uma necessidade concreta.

---

# 2. Contexto do desafio original

O desafio solicita o desenvolvimento de um serviço para gerenciar menus de um site corporativo.

O menu é composto por itens e subitens, permitindo níveis ilimitados de aninhamento.

Cada item deve ser cadastrado individualmente e armazenado como um registro independente no banco de dados.

**Fonte oficial:** o enunciado ("PDF oficial", citado ao longo deste documento) está em `docs/desafio/menu.pdf`. Ele é local e não entra nos commits (excluído via `.git/info/exclude`). Os arquivos de referência ficam em `backend-desafio/.docs/`.

**Base do desenvolvimento:** branch `boilerplate`. O readme do desafio pede para "incrementar/adicionar as funcionalidades solicitadas ao *boiler-plate*", e o PDF pede que a API seja desenvolvida "em cima da arquitetura apresentada no *boiler-plate*".

## 2.1 Requisitos funcionais oficiais

1. O menu precisa possuir aninhamento infinito.
2. Cada item deve ser cadastrado individualmente.
3. Cada item deve ser armazenado como um registro único no banco de dados.
4. Deve ser possível criar itens principais e subitens.
5. Deve ser possível excluir itens.
6. Deve ser possível consultar o menu completo.
7. A consulta deve retornar a estrutura hierárquica em JSON, conforme o exemplo fornecido.

## 2.2 Exemplo conceitual

Eletrodomésticos
- Televisores
  - LCD
    - 110
    - 220
  - Plasma

Informática
- Computadores
  - Apple
    - MacBook
      - Cabos
    - iMac

## 2.3 Contrato original da API

### Criar item

`POST /api/v1/menu`

Corpo:

```json
{
  "name": "Televisores",
  "relatedId": "1"
}
```

O campo `relatedId` é opcional e representa o identificador do item pai.

O PDF declara `relatedId (Number, opcional)`, mas o próprio exemplo diz "deve-se passar o id de Eletrodomésticos (\"1\")", a resposta declara `id: (String)` e a árvore usa ids `"1"` a `"12"`. A resolução dessa inconsistência está na ADR-005.

Resposta:

HTTP 201

```json
{
  "id": "2"
}
```

### Excluir item

`DELETE /api/v1/menu/{id}`

Resposta:

HTTP 200.

### Consultar menu

`GET /api/v1/menu`

Resposta:

HTTP 200.

Exemplo:

```json
[
  {
    "id": "1",
    "name": "Eletrodomésticos",
    "submenus": [
      {
        "id": "2",
        "name": "Televisores",
        "submenus": [
          {
            "id": "3",
            "name": "LCD",
            "submenus": [
              {
                "id": "4",
                "name": "110"
              },
              {
                "id": "5",
                "name": "220"
              }
            ]
          },
          {
            "id": "6",
            "name": "Plasma"
          }
        ]
      }
    ]
  }
]
```

O exemplo acima está resumido. O PDF traz também o ramo "Informática" (ids `"7"` a `"12"`: Computadores › Apple › MacBook › Cabos, e iMac). O PDF é a referência completa.

O exemplo oficial não apresenta o campo `submenus` nos itens folha. A implementação deverá preservar esse formato, salvo se houver evidência de que o contrato ou os testes esperam outra representação.

Nos exemplos, os irmãos aparecem em ordem crescente de id, que corresponde à ordem de criação. A implementação adota essa ordem (ADR-010).

---

# 3. Princípios arquiteturais

Toda decisão deverá respeitar os seguintes princípios.

## 3.1 KISS — Keep It Simple

Preferir soluções simples, compreensíveis e de fácil manutenção.

Não adicionar camadas, abstrações ou dependências sem necessidade concreta.

## 3.2 YAGNI — You Aren't Gonna Need It

Não implementar funcionalidades futuras apenas porque poderiam ser úteis.

Uma possível necessidade futura não é, isoladamente, justificativa para adicionar complexidade agora.

## 3.3 SOLID

Aplicar os princípios SOLID quando contribuírem para a organização e manutenção do código.

Não criar abstrações artificiais apenas para demonstrar conhecimento dos princípios.

## 3.4 DRY

Evitar duplicação de regras e comportamentos.

Não criar abstrações genéricas prematuras para eliminar pequenas repetições que ainda não representam um problema real.

## 3.5 Separation of Concerns

Manter responsabilidades bem definidas:

- Controllers: comunicação HTTP.
- Services: regras de negócio e casos de uso.
- Models: estrutura e persistência.
- Validation: validação dos dados.
- Middlewares: comportamentos transversais, quando necessários.

A estrutura deverá respeitar os padrões existentes no boilerplate.

## 3.6 Evidence-Based Engineering

Nenhuma afirmação de performance deverá ser apresentada como resultado comprovado sem testes.

Diferenciar claramente:

- Expectativa arquitetural.
- Hipótese técnica.
- Resultado medido.
- Limitação conhecida.

## 3.7 Trade-offs explícitos

Toda decisão arquitetural relevante deverá apresentar:

- Problema que resolve.
- Alternativas consideradas.
- Justificativa da escolha.
- Benefícios.
- Custos e desvantagens.
- Critério de validação.

---

# 4. Inspeção obrigatória do boilerplate

Antes de qualquer implementação, o agente deverá inspecionar o projeto disponibilizado pela Paketa.

O boilerplate é a base obrigatória do desenvolvimento.

Não iniciar uma aplicação completamente nova sem demonstrar uma necessidade concreta.

## 4.1 Itens que deverão ser analisados

- Estrutura de diretórios.
- Configuração do TypeScript.
- Configuração do Express.
- Conexão com MongoDB.
- Models existentes.
- Controllers existentes.
- Rotas existentes.
- Validações existentes.
- Middlewares.
- Tratamento de erros.
- Dependências instaladas.
- Scripts disponíveis.
- Configuração de ambiente.
- Documentação Postman e Insomnia.
- Arquivos de exemplo dos documentos de menu.
- Configurações existentes que possam interferir no Docker.

## 4.2 Reaproveitamento

Priorizar as dependências e convenções existentes.

Exemplos:

- Utilizar Yup caso já esteja presente e seja suficiente.
- Utilizar Mongoose caso seja o padrão existente.
- Preservar a configuração atual do TypeScript quando adequada.
- Aproveitar a organização atual de controllers, models e routes.

Não instalar uma nova biblioteca quando a existente já resolve adequadamente o problema.

## 4.3 Relatório inicial obrigatório

Antes de implementar, entregar um relatório contendo:

1. Estrutura encontrada.
2. Dependências existentes.
3. Pontos que podem ser reaproveitados.
4. Problemas encontrados.
5. Adequações necessárias.
6. Ambiguidades do desafio.
7. Decisões que precisam de validação.
8. Proposta de integração com Docker.
9. Riscos técnicos identificados.

Não modificar o código funcional durante essa primeira etapa de inspeção.

## 4.4 Resultado do Discovery (2026-11-29)

**Estrutura:** `backend-desafio/src/{index.ts, routes/, controllers/, models/, validation/}`, só com o CRUD de `user`. Não há services, middlewares, tratamento de erros nem testes. `src/index.ts` conecta o banco, monta o app e chama `listen` no mesmo arquivo.

**Dependências do boilerplate:** `express ^4.17`, `mongoose ^6.2`, `yup ^0.32`, `dotenv`, `typescript ^4.5`, `ts-node`, `nodemon`, `@types/node ^17`. O único script é `start` (`nodemon src/index.ts`); `test` só faz `echo`. O `package-lock.json` é ignorado pelo `.gitignore`.

**Reaproveitado:** a organização routes → validation → controller → model, a resposta `{ id }` com 201, Mongoose, Yup, dotenv, as variáveis `MONGO_URL`/`HOST`/`PORT` e o estilo do `prettier.config.js`.

**Problemas reproduzidos no boilerplate** (detalhes na seção 31):

- Handlers async sem tratamento: no Express 4, um erro E11000 ou um timeout do banco derruba o processo.
- `delete`/`update` de user usam o filtro `{ id: user.id }`, que o Mongoose descarta: a operação atinge um documento arbitrário.
- `ObjectId.isValid` aceita o número `1` e qualquer string de 12 caracteres.
- Yup 0.32 sem `strict` aceita `name` numérico, booleano ou só com espaços.
- Sem middleware de erro: JSON malformado volta como HTML com stack trace.
- `tsc --noEmit` falha no boilerplate intacto (`TS2403`, `@types/node` 17); `npm ci` é impossível sem lockfile.
- `contributing.md` cita a pasta `/api_clients`, que não existe; `HOST` padrão é `https://localhost`, mas o servidor é HTTP.

**Arquivos de referência:**

- `menus-documents.json` usa `_id` e `relatedId` como strings numéricas (`"1"`, `"2"`…), fora de ordem.
- `menus-tree.json` diverge do PDF em dois pontos: usa `nome` em vez de `name` e, no item "Immortalized", `submenus` é um objeto, não um array. Por isso o teste de contrato usa o exemplo do PDF como referência.
- As coleções Postman/Insomnia só cobrem `/user`, em `http://localhost:8000`.

---

# 5. Idioma e convenções do projeto

## ADR-001 — Idioma técnico

**Decisão: desenvolver o projeto em inglês.**

O inglês deverá ser utilizado como padrão para os elementos técnicos do projeto.

Isso inclui:

- Nomes de arquivos.
- Nomes de diretórios.
- Classes.
- Interfaces.
- Types.
- Variáveis.
- Funções.
- Métodos.
- Comentários.
- Mensagens de log.
- Códigos de erro.
- Documentação técnica.
- README.
- Testes.
- Descrições de operações da API.

Exemplos:

- `MenuController`
- `MenuService`
- `MenuModel`
- `createMenuItem`
- `findMenuTree`
- `childrenCount`
- `MENU_NOT_FOUND`

### Restrição importante

O idioma não poderá modificar o contrato oficial da API.

Os seguintes nomes deverão permanecer exatamente como definidos no desafio:

- `name`
- `relatedId`
- `id`
- `submenus`

Os endpoints também deverão permanecer conforme o contrato original.

O campo persistido no banco também se chama `relatedId` (decisão na ADR-004), igual ao `menus-documents.json`. Como já está em inglês, não fere esta ADR; variáveis locais podem usar `parentId` quando isso deixar o código mais claro.

Mensagens de erro internas poderão estar em inglês, desde que os códigos e status sejam consistentes.

**Justificativa:** padronização técnica, legibilidade e alinhamento com práticas comuns de desenvolvimento de software.

---

# 6. Infraestrutura e ambiente Docker

## ADR-002 — Docker e Docker Compose

**Decisão: utilizar Docker como padrão de desenvolvimento e execução do projeto.**

Todos os projetos do ambiente de desenvolvimento utilizam Docker. Portanto, o desafio deverá seguir esse padrão.

A configuração Docker será criada após a inspeção do boilerplate, respeitando sua estrutura e suas necessidades.

A aplicação não deverá depender da instalação local de Node.js ou MongoDB para ser executada.

## 6.1 Containers iniciais

A infraestrutura inicial deverá conter apenas os serviços necessários:

**API** (serviço `api`)
- Imagem `node:26` (LTS ativa; versões na ADR-019).
- TypeScript executado com `tsx watch` em desenvolvimento.
- Express 5.
- Dependências instaladas a partir do `package-lock.json`.

**Database** (serviço `mongo`)
- Imagem `mongo:8.0`, com versão fixada.
- Standalone (sem replica set): nenhuma decisão aceita depende de transações (ADR-009).
- Persistência em volume nomeado.

Não adicionar Redis, RabbitMQ, Kafka ou outros serviços sem justificativa concreta.

## 6.2 Arquivos esperados

A estrutura deverá contemplar, conforme a organização final do boilerplate:

```text
repo/
├── docker-compose.yml          # orquestra api + mongo
├── readme.md
└── backend-desafio/            # build context da API (projeto da Paketa autocontido)
    ├── Dockerfile
    ├── .dockerignore
    ├── .env.example
    ├── package.json
    ├── package-lock.json       # versionado (ADR-019)
    ├── tsconfig.json
    ├── src/
    └── tests/
```

**Decisão:** `docker-compose.yml` na raiz; `Dockerfile` e `.dockerignore` dentro de `backend-desafio/`, que é o build context. Assim o projeto da Paketa continua autocontido e o compose fica no ponto de entrada do repositório.

## 6.3 Docker Compose

O `docker-compose.yml` deverá definir:

- Serviço da API.
- Serviço MongoDB.
- Rede interna.
- Volume persistente do MongoDB.
- Variáveis de ambiente.
- Portas necessárias.
- Health check do banco.
- Dependência de inicialização da API em relação à saúde do banco, quando suportada pela versão do Compose.

A API deverá utilizar o nome do serviço MongoDB como hostname na conexão interna, em vez de depender de `localhost`.

Proposta de referência (os detalhes finais são validados na Fase 1):

```yaml
services:
  api:
    build: ./backend-desafio
    command: npm run dev            # tsx watch src/server.ts
    environment:
      NODE_ENV: development
      PORT: 8000
      MONGO_URL: mongodb://mongo:27017/menu
    ports:
      - "8000:8000"
    volumes:
      - ./backend-desafio:/app
      - /app/node_modules           # preserva as dependências instaladas na imagem
    depends_on:
      mongo:
        condition: service_healthy

  mongo:
    image: mongo:8.0
    volumes:
      - mongo-data:/data/db
    healthcheck:
      test: ["CMD", "mongosh", "--quiet", "--eval", "db.adminCommand('ping')"]
      interval: 5s
      timeout: 5s
      retries: 10

volumes:
  mongo-data:
```

A porta do Mongo não precisa ser publicada no host. Se for útil para inspeção local, publicar em porta explícita e documentar.

Na v1.3, o serviço `api` ganhou healthcheck em `GET /health` (ADR-016); o `docker-compose.yml` versionado é a referência final.

## 6.4 Dockerfile

O Dockerfile deverá:

- Utilizar uma imagem oficial Node.js apropriada.
- Instalar dependências de maneira reproduzível.
- Aproveitar o cache de camadas.
- Executar a aplicação corretamente.
- Respeitar a configuração TypeScript do projeto.

Quando possível, separar adequadamente as necessidades de desenvolvimento e execução.

Não adicionar multi-stage builds ou otimizações de imagem desnecessárias se não houver benefício claro no escopo atual.

**Decisão:** imagem única de desenvolvimento (`node:26`), com `COPY package.json package-lock.json` seguido de `npm ci` antes de copiar o código, para aproveitar o cache de camadas. A instalação reproduzível exige o lockfile versionado, que hoje é ignorado pelo `.gitignore` do boilerplate; essa mudança faz parte da ADR-019.

## 6.5 Ambiente de desenvolvimento

O ambiente deverá permitir:

- Hot reload com `tsx watch` (substitui nodemon + ts-node; ver ADR-019). Em bind mount no WSL, pode ser necessário polling; validar na Fase 1.
- Desenvolvimento dentro do container.
- Comunicação com MongoDB pela rede interna.
- Persistência dos dados durante reinicializações.
- Acompanhamento de logs.
- Execução de testes.

## 6.6 Variáveis de ambiente

Criar `.env.example` com as variáveis necessárias.

Exemplos:

```env
NODE_ENV=development
HOST=http://localhost
PORT=8000
MONGO_URL=mongodb://mongo:27017/menu
```

**Decisão:** manter os nomes do boilerplate (`MONGO_URL`, `HOST`, `PORT`) e a porta 8000, que também é a usada nas coleções Postman e Insomnia. A versão 1.1 citava `MONGODB_URI` e porta 3000, que o código não lê.

Remover o fallback silencioso para `mongodb://localhost:27017/local`: dentro do container ele aponta para o lugar errado e o servidor sobe "saudável" sem banco (achado 12 da seção 31). Sem `MONGO_URL`, a aplicação deve falhar no startup com mensagem clara.

Testes usam o banco `menu_test`, definido por variável de ambiente.

Não versionar segredos.

## 6.7 Persistência

Os dados do MongoDB deverão ser armazenados em volume nomeado.

O comando normal de encerramento não deverá apagar os dados.

A remoção dos volumes deverá ser uma operação explícita.

## 6.8 Comandos documentados

O README deverá explicar como executar:

```bash
docker compose up --build -d
```

Acompanhar logs:

```bash
docker compose logs -f
```

Parar os containers:

```bash
docker compose down
```

Remover containers e volumes, quando intencionalmente necessário:

```bash
docker compose down -v
```

## 6.9 Critério de aceite Docker

Um desenvolvedor deverá conseguir iniciar a aplicação utilizando Docker Compose, sem precisar instalar localmente Node.js ou MongoDB.

A infraestrutura deverá ser reproduzível e possuir documentação suficiente para execução e diagnóstico.

---

# 7. Arquitetura da aplicação

## ADR-003 — Estilo arquitetural

**Decisão: utilizar um monólito modular.**

A aplicação será um único serviço Node.js, organizado em módulos e responsabilidades.

Não existe requisito que justifique a divisão em microsserviços.

### Alternativa A — Microsserviços

Vantagens:
- Independência de implantação.
- Possibilidade de escalabilidade independente.
- Separação de domínios.

Desvantagens:
- Maior complexidade operacional.
- Comunicação entre serviços.
- Mais pontos de falha.
- Necessidade de observabilidade e infraestrutura adicionais.

### Alternativa B — Monólito modular

Vantagens:
- Menor complexidade.
- Facilidade de desenvolvimento.
- Menos infraestrutura.
- Simplicidade de testes.
- Organização interna suficiente para o domínio atual.

Desvantagem:
- Componentes compartilham o mesmo processo de execução e implantação.

**Justificativa:** o domínio atual é pequeno e não apresenta necessidade de implantação ou escalabilidade independente.

---

# 8. Modelagem dos dados

## ADR-004 — Modelo hierárquico

**Decisão aceita: utilizar Adjacency List.**

Cada item será um documento independente, contendo uma referência ao respectivo item pai.

Modelo:

```json
{
  "_id": "ObjectId",
  "name": "Televisores",
  "relatedId": "ObjectId",
  "childrenCount": 0
}
```

- `relatedId`: referência ao pai. O nome é o mesmo do contrato e do `menus-documents.json`, o que evita uma camada de tradução entre API e banco. Nos itens principais, o campo fica ausente (ou `null`); a consulta `{ relatedId: null }` encontra os dois casos.
- `childrenCount`: quantidade de filhos diretos, mantida de forma atômica. Existe só para garantir a exclusão restrita sob concorrência (ADR-009). É campo interno e não aparece na API.

**Alternativa descartada:** persistir como `parentId` e traduzir para `relatedId` na API. É mais semântico, mas adiciona mapeamento nos dois sentidos e impede carregar o fixture de referência como está.

A estrutura não deverá armazenar todos os descendentes dentro do documento do item principal.

## 8.1 Justificativa

O modelo atende diretamente ao requisito de independência dos registros.

Cada item pode ser criado, consultado e excluído individualmente.

Também permite níveis arbitrários de hierarquia sem precisar alterar a estrutura do documento conforme a profundidade aumenta.

## 8.2 Alternativas

| Modelo | Vantagens | Desvantagens |
|---|---|---|
| Adjacency List | Simples e flexível | Exige montagem da árvore na leitura |
| Materialized Path | Facilita consultas de descendentes | Atualizações de caminho mais complexas |
| Documentos embutidos | Leitura hierárquica simples | Dificulta independência dos registros e crescimento |

**Conclusão:** Adjacency List é a opção mais adequada ao requisito explícito de cada item ser um registro independente.

## 8.3 Profundidade

A implementação não deverá depender de uma profundidade fixa.

Não criar estruturas limitadas a dois, três ou cinco níveis.

O algoritmo de montagem da árvore deverá funcionar com profundidades arbitrárias, dentro dos limites reais de recursos da aplicação e do banco.

---

# 9. Identificadores e contrato de dados

## ADR-005 — Estratégia de identificação

O desafio apresenta uma inconsistência:

- O campo `relatedId` é declarado como Number.
- O exemplo de resposta utiliza String.
- O exemplo da árvore apresenta IDs como strings numéricas.

Essa diferença precisa ser investigada antes de fechar a implementação.

## 9.1 Procedimento obrigatório

O agente deverá:

1. Inspecionar os arquivos de exemplo do boilerplate.
2. Inspecionar `menus-documents.json`.
3. Inspecionar `menus-tree.json`.
4. Verificar como os identificadores são representados.
5. Comparar os exemplos com o contrato do PDF.
6. Identificar possíveis implicações nos testes automatizados.

## 9.2 Alternativa A — ObjectId

Utilizar ObjectId internamente no MongoDB e representar o identificador externamente como String.

Vantagens:
- Compatibilidade natural com MongoDB e Mongoose.
- Geração de identificadores sem depender de contador central.
- Simplicidade operacional.

Desvantagens:
- Não corresponde literalmente à declaração Number de `relatedId`.
- Exige conversão e validação do identificador recebido.

## 9.3 Alternativa B — Identificador numérico

Utilizar identificadores numéricos com estratégia segura de geração.

Vantagens:
- Compatibilidade literal com `relatedId: Number`.

Desvantagens:
- Necessidade de estratégia de geração.
- Controle de concorrência na geração de IDs.
- Possível necessidade de contador atômico.

## 9.4 Decisão (aceita)

**ObjectId no banco, String na API.** `id` e `relatedId` trafegam como string hexadecimal de 24 caracteres.

Resultado do procedimento 9.1:

- O PDF admite duas leituras: declara `relatedId` Number, mas o exemplo passa `"1"`, a resposta é String e a árvore usa strings.
- `menus-documents.json` usa `_id` e `relatedId` como strings numéricas.
- O boilerplate já usa ObjectId como padrão de identificador (model e validação de `user`).
- Não existem testes automatizados fornecidos pela Paketa.

Justificativa:

- Nativo do MongoDB/Mongoose, sem contador central. Um contador sequencial seria um ponto único de escrita (gargalo) e mais código para explicar e testar.
- Ordenar por `_id` dá a ordem de criação (o ObjectId começa com um timestamp), o mesmo efeito dos ids crescentes do exemplo do PDF.
- Os ids `"1"` a `"12"` do PDF são ilustrativos; o contrato exige que `id` seja String, e isso é preservado.

Custos aceitos:

- `relatedId` numérico (`1`) é rejeitado com 400. O desvio em relação ao "Number" do PDF é intencional e documentado.
- O fixture `menus-documents.json` não pode ser inserido como está; os testes geram ids próprios e comparam a **forma** da árvore, não os valores dos ids (§21.0).

Validação de identificadores: regex `^[0-9a-fA-F]{24}$` em `id` (parâmetro de rota) e `relatedId` (corpo). **Não usar `mongoose.Types.ObjectId.isValid`**, que aceita o número `1` e qualquer string de 12 caracteres (achado 7 da seção 31). Id com formato inválido retorna 400 `INVALID_REQUEST`.

**Alternativas descartadas:** id numérico com contador atômico (literal em relação ao PDF, mas com gargalo e mais complexidade); string livre/UUID (não atende nem o Number nem o exemplo).

---

# 10. Regras de unicidade

## ADR-006 — Unicidade do nome

O desafio declara:

`name (String, único, not-null)`

O escopo da unicidade não está explicitado.

Existem duas interpretações.

## 10.1 Unicidade global

Não podem existir dois itens com o mesmo nome em toda a árvore.

Exemplo:

```text
Eletrodomésticos
  Acessórios

Informática
  Acessórios
```

Nesse cenário, o segundo `Acessórios` seria inválido.

Vantagem:
- Interpretação mais restritiva da declaração de nome único.
- Índice único simples.

Desvantagem:
- Restringe nomes que poderiam ser válidos em contextos diferentes.

## 10.2 Unicidade entre irmãos

Itens com o mesmo pai não podem ter nomes repetidos, mas nomes iguais em outros ramos são permitidos.

Vantagem:
- Permite reutilização de nomes em contextos diferentes.
- Representa uma regra comum em estruturas hierárquicas.

Desvantagem:
- É uma interpretação menos restritiva que a declaração literal.

## 10.3 Decisão (aceita)

**Unicidade global**, garantida pelo índice único `{ name: 1 }`.

Justificativa: é a leitura literal de "name (String, único, not-null)" e todos os exemplos têm nomes distintos. Escolher "entre irmãos" seria interpretar além do texto (§28.1).

Registro de mercado: catálogos como os de grandes marketplaces costumam permitir o mesmo nome em ramos diferentes ("Acessórios" em várias categorias), o que corresponde à unicidade entre irmãos. A troca é uma mudança de índice para `{ relatedId: 1, name: 1 }` com `unique: true`, sem impacto no restante do modelo.

Regras:

- A garantia está no índice, não em consulta prévia. Violação (erro 11000) retorna 409 `MENU_NAME_ALREADY_EXISTS`.
- `name` passa por `trim`. Vazio ou só com espaços retorna 400 `INVALID_REQUEST`.
- `name` precisa ser string de verdade: Yup em modo `strict`, para que `123` ou `true` não sejam convertidos (achado 7).
- Comparação diferencia maiúsculas de minúsculas ("TV" e "tv" são nomes diferentes).
- O startup aguarda `await Menu.init()` e falha se o índice não puder ser criado. Sem isso, um índice que falha no build simplesmente não existe, e duplicatas passam sem erro (achado 11).

Limite de tamanho de `name`: definir um máximo razoável (por exemplo, 100 caracteres) na validação, para limitar payload e tamanho de índice.

---

# 11. Índices MongoDB

## ADR-007 — Estratégia de indexação

A indexação deverá atender às operações reais do sistema.

**Decisão:** cada índice está ligado a uma consulta ou restrição real.

| Índice | Atende | Quando |
|---|---|---|
| `{ _id: 1 }` (padrão) | GET completo (`find().sort({ _id: 1 })`), busca do pai no POST, DELETE condicional | Sempre |
| `{ name: 1 }`, `unique: true` | Unicidade global (ADR-006) | Sempre |
| `{ relatedId: 1, _id: 1 }` | Filhos diretos de um item, em ordem estável e paginável | **Somente** se o endpoint progressivo da ADR-011 for implementado |

A versão 1.1 propunha `{ parentId: 1, _id: 1 }` desde o início. Com o `childrenCount` (ADR-009), nenhuma operação obrigatória consulta filhos por pai, então esse índice só se justifica com o endpoint de filhos.

Não adicionar índices sem demonstrar qual consulta ou restrição eles atendem.

Os índices são criados pelo Mongoose (`autoIndex`) e o startup aguarda `Menu.init()`. Nos testes, a limpeza entre casos usa `deleteMany`: `drop`/`dropDatabase` removem o índice único e o teste de duplicidade passa a aceitar duplicatas (achado 10).

A existência e o comportamento dos índices deverão ser verificados no MongoDB utilizado durante os testes.

---

# 12. Criação de itens

## ADR-008 — Fluxo de criação

Endpoint:

`POST /api/v1/menu`

Corpo:

```json
{
  "name": "Televisores",
  "relatedId": "6b0ccadb4513a05d3a889270"
}
```

O campo `relatedId` é opcional. Ausente ou `null` cria um item principal.

## 12.1 Regras

1. `name` é obrigatório.
2. `name` precisa ser uma String válida (strict, `trim`, não vazia, tamanho máximo).
3. O item deve respeitar a regra de unicidade global (ADR-006).
4. Se `relatedId` for informado, precisa ter formato de ObjectId (senão 400) e o item pai precisa existir (senão 404 `PARENT_NOT_FOUND`).
5. Não permitir referências inválidas.
6. O item deverá ser persistido como documento independente.
7. A resposta deverá seguir o contrato original: 201 com `{ "id": "<string>" }`.
8. Campos desconhecidos no corpo são ignorados (não são persistidos).

## 12.2 Fluxo

1. Validar o corpo (Yup).
2. Se houver `relatedId`: `updateOne({ _id: relatedId }, { $inc: { childrenCount: 1 } })`. Se `matchedCount` for 0, o pai não existe: retornar 404 `PARENT_NOT_FOUND`. Essa operação é atômica, então "verificar se o pai existe" e "reservar a vaga de filho" acontecem juntos.
3. Criar o item.
4. Se o passo 3 falhar (por exemplo, nome duplicado), desfazer o passo 2 com `$inc: { childrenCount: -1 }` e propagar o erro (409, 400 ou 500).
5. Retornar 201 com o `id`.

Falha entre os passos 2 e 4 (queda do processo) deixa `childrenCount` maior que o real. O efeito é seguro: o pai fica impossível de excluir, mas nenhum filho fica órfão. Esse caso é limitação documentada.

Resposta:

```json
{
  "id": "ID_DO_ITEM"
}
```

## 12.3 Concorrência

A validação de unicidade deverá ser garantida pelo índice do banco.

Não confiar apenas em uma consulta prévia para garantir que dois cadastros concorrentes não criem duplicidade.

---

# 13. Exclusão de itens

## ADR-009 — Comportamento de exclusão

Endpoint:

`DELETE /api/v1/menu/{id}`

O desafio não especifica o comportamento quando o item possui descendentes.

## 13.1 Alternativa A — Exclusão em cascata

Excluir o item e todos os seus descendentes.

Vantagens:
- Operação simples para o usuário.
- Mantém a árvore sem descendentes órfãos.

Desvantagens:
- Pode excluir grandes quantidades de dados.
- Um erro pode remover uma árvore inteira.
- Exige estratégia de exclusão consistente.

## 13.2 Alternativa B — Exclusão restrita

Impedir a exclusão de um item que possui filhos.

Vantagens:
- Protege a integridade dos dados.
- Evita exclusões acidentais de subárvores.
- É uma regra simples de explicar e testar.

Desvantagens:
- Exige excluir os filhos antes do pai.

## 13.3 Decisão (aceita)

**Exclusão restrita, garantida por contador atômico no pai.**

O DELETE é uma única operação atômica:

```typescript
const deleted = await Menu.findOneAndDelete({ _id: id, childrenCount: 0 })
```

- Se apagou: decrementar o contador do pai, quando houver (`$inc: { childrenCount: -1 }` no `relatedId` do item apagado), e retornar 200 com `{ "id": "<id>" }`, no mesmo formato de resposta do boilerplate.
- Se não apagou: verificar se o item existe. Não existe: 404 `MENU_NOT_FOUND`. Existe: 409 `MENU_HAS_CHILDREN`.

Por que funciona: o POST de filho (ADR-008) e o DELETE do pai disputam **o mesmo documento** (o pai). O MongoDB garante atomicidade em operações sobre um único documento. Ou o incremento acontece antes e o DELETE não encontra `childrenCount: 0`, ou o DELETE acontece antes e o incremento não encontra o pai. Não há janela para órfão, e não é preciso replica set nem transação.

Explicação de entrevista em uma frase: "o pai conta os filhos; criar filho incrementa o contador só se o pai existir; apagar só funciona se o contador for zero; as duas operações são atômicas no mesmo documento".

Se o item possuir filhos, retornar HTTP 409 Conflict com código de erro de negócio:

```json
{
  "error": {
    "code": "MENU_HAS_CHILDREN",
    "message": "Cannot delete a menu item that has children."
  }
}
```

Se o item não existir, retornar HTTP 404.

Se a exclusão ocorrer com sucesso, retornar HTTP 200.

## 13.4 Integridade e concorrência

Evidência da Fase 0 (seção 31, achados 1 e 2):

- "Consultar se há filhos e depois apagar" gerou órfãos em 300 de 300 rodadas concorrentes de DELETE do pai com POST de filho.
- Transações não estão disponíveis no MongoDB standalone (`Transaction numbers are only allowed on a replica set member or mongos`).
- Mesmo com replica set, as duas transações gravam documentos diferentes e as duas fazem commit (write skew): o órfão continua possível sem um conflito de escrita forçado.

Por isso a decisão usa o contador no pai, que cria exatamente esse ponto de conflito sem precisar de transação.

Alternativas descartadas:

- **Cascata:** também deixa órfãos na corrida (um filho criado durante a cascata) e uma chamada errada apaga uma subárvore inteira.
- **Consulta seguida de exclusão:** comprovadamente gera órfãos.
- **Transação com replica set:** exige mudar a infraestrutura e ainda depende de conflito forçado.

Critério de validação: o teste de concorrência (§21.4) executa N rodadas de DELETE do pai em paralelo com POST de filho e exige **zero órfãos**, com cada rodada resultando em 409 no DELETE ou 404 no POST, nunca 200 e 201 juntos.

Não adicionar exclusão em cascata ou soft delete sem justificativa e decisão explícita.

---

# 14. Consulta da árvore completa

## ADR-010 — Algoritmo de montagem da árvore

Endpoint:

`GET /api/v1/menu`

Este endpoint é obrigatório e deverá retornar o menu completo.

A estratégia proposta é consultar os registros necessários e montar a árvore na aplicação.

## 14.1 Evitar consultas recursivas ao banco

Não executar uma consulta ao MongoDB para cada item ou nível da árvore.

Isso produziria um padrão de consultas N+1 e aumentaria o custo de leitura conforme a hierarquia cresce.

## 14.2 Estratégia (aceita)

1. Uma única consulta: `Menu.find({}, { name: 1, relatedId: 1 }).sort({ _id: 1 }).lean()`.
2. Criar um `Map` indexado pelo id **em string**.
3. Criar o nó de saída de cada item, sem `submenus`.
4. Segunda passada: associar cada filho ao pai, criando `submenus` só quando o primeiro filho aparece.
5. Itens sem `relatedId` são raízes.
6. Item cujo pai não existe (órfão): registrar em log com o id e omitir da resposta.
7. Retornar as raízes.

Como a consulta vem ordenada por `_id`, raízes e irmãos saem em ordem de criação.

Código de referência:

```typescript
type MenuNode = { id: string; name: string; submenus?: MenuNode[] }

const items = await Menu.find({}, { name: 1, relatedId: 1 }).sort({ _id: 1 }).lean()
const nodes = new Map<string, MenuNode>()

for (const item of items) {
  nodes.set(item._id.toString(), { id: item._id.toString(), name: item.name })
}

const roots: MenuNode[] = []

for (const item of items) {
  const node = nodes.get(item._id.toString())!

  if (!item.relatedId) {
    roots.push(node)
    continue
  }

  const parent = nodes.get(item.relatedId.toString())
  if (!parent) {
    console.warn('orphan menu item', { id: node.id, relatedId: item.relatedId.toString() })
    continue
  }

  ;(parent.submenus ??= []).push(node)
}
```

Correções em relação ao exemplo da versão 1.1, comprovadas na Fase 0 (achado 4):

- As chaves do `Map` precisam ser string. `relatedId` vem do banco como objeto ObjectId e o `Map` compara por identidade: sem `toString()`, nenhum filho encontra o pai e a árvore perde todos os descendentes sem erro.
- A chave de saída é `submenus`, não `children`, e folhas não recebem a chave.
- O órfão é registrado em log em vez de descartado em silêncio.

Alternativas de montagem descartadas:

| Alternativa | Por que não |
|---|---|
| Uma consulta por item ou nível, recursiva | N+1: o número de consultas cresce com o número de itens |
| Uma consulta, mas `filter` na lista inteira para achar os filhos de cada nó | O(n²): com 100 mil itens, são 10 bilhões de comparações |
| `$graphLookup` no MongoDB | Opção nativa, que resolve a hierarquia no banco. O pipeline de aninhamento fica mais complexo e cada raiz carrega todos os descendentes num único documento, sujeito ao limite de 16 MB; a montagem do aninhamento continua sendo necessária |
| **Uma consulta + `Map` (escolhida)** | O(n) em tempo e memória, código curto e fácil de testar |

## 14.3 Complexidade esperada

Para N registros:

- Tempo de montagem: O(n).
- Memória auxiliar: O(n).

Essa complexidade não representa garantia de tempo de resposta. Medido em §22.4: o tempo cresce de forma aproximadamente linear (de 2,6 µs por item (10 mil) a 3,5 µs (1 milhão) numa requisição isolada), e a maior parte vai para a decodificação BSON e para a montagem, não para o MongoDB.

O custo total também depende de:

- Leitura no MongoDB.
- Volume de documentos.
- Tamanho dos nomes.
- Profundidade e distribuição da árvore.
- Serialização JSON.
- Memória disponível.
- Transferência da resposta.

## 14.4 Profundidade

Preferir montagem iterativa, evitando recursão da aplicação que possa causar estouro de pilha em árvores muito profundas.

A serialização e os limites reais do runtime também deverão ser considerados.

**Limite medido na Fase 0 (achado 6):** a montagem iterativa não remove o limite de profundidade, porque `JSON.stringify` (usado por `res.json`) é recursivo. No Node 22.22, o maior encadeamento serializável ficou entre **2.051 e 2.082 níveis**; acima disso, `RangeError: Maximum call stack size exceeded` e HTTP 500.

**Remedição no Node 26 (implementação, 2026-11-30):** dentro do container `node:26` (v26.13.1), `JSON.stringify` serializou encadeamentos de 3.000, 10.000, 100.000 e 1.000.000 de níveis sem erro, e um GET ponta a ponta com 50.000 níveis no banco `menu_test` devolveu 200. O limite de cerca de 2.000 níveis era do Node 22 e **não se aplica ao runtime adotado**.

Decisão: "aninhamento infinito" é atendido no modelo (nenhuma profundidade fixa) e, no Node 26, a serialização não impõe limite prático na faixa medida (até 1.000.000 de níveis). O limite real passa a ser memória e tamanho da resposta. O teste unitário de profundidade usa 1.000 níveis. A medição vale para este runtime: uma troca de versão do Node exige medir de novo.

## 14.5 Formato de saída

Preservar o formato do desafio:

```json
[
  {
    "id": "1",
    "name": "Eletrodomésticos",
    "submenus": [
      {
        "id": "2",
        "name": "Televisores"
      }
    ]
  }
]
```

Os itens folha não deverão conter `submenus` se esse for o formato efetivamente esperado pelo contrato.

## 14.6 Integridade da árvore

O algoritmo não deverá associar silenciosamente registros com referências inválidas.

O agente deverá definir como detectar e tratar registros órfãos ou inconsistentes.

A solução não deverá esconder inconsistências de dados sem registrá-las.

**Decisão:** órfãos são omitidos da resposta e registrados em log (`warn`, com `id` e `relatedId`). Com a ADR-009, órfãos não devem surgir pela API; o log existe para detectar dados inseridos por fora dela.

---

# 15. Consultas progressivas

## ADR-011 — Estratégia complementar de leitura

O desafio exige uma consulta completa, mas uma aplicação real pode possuir uma árvore muito grande.

Uma resposta contendo todos os itens pode gerar:

- Grande consumo de memória.
- Alto custo de serialização.
- Respostas HTTP grandes.
- Transferência desnecessária de dados quando o consumidor precisa apenas de um ramo.

Como melhoria complementar, considerar endpoints de leitura progressiva.

Exemplos:

`GET /api/v1/menu/roots`

Retorna apenas os itens principais.

`GET /api/v1/menu/{id}/children`

Retorna os filhos diretos de um item.

Essa abordagem permite que um consumidor navegue pela hierarquia sob demanda.

**Referência de mercado (premissa, não medida):** menus de categoria de grandes marketplaces têm três características: muita leitura e pouca escrita (categorias mudam raramente), carregamento por demanda (primeiro as categorias principais, depois os filhos do que o usuário abre) e cache HTTP/CDN intenso. A fluidez vem de ler pouco e de cachear, não de um algoritmo sofisticado.

**Decisão:** o obrigatório é o GET completo, com uma consulta e montagem O(n). Como evolução opcional da Fase 5, e só depois do obrigatório testado:

1. `GET /api/v1/menu/{id}/children`, com o índice `{ relatedId: 1, _id: 1 }` (ADR-007). Raízes podem ser servidas pelo mesmo endpoint ou por `GET /api/v1/menu/roots`.
2. Cache HTTP com `ETag` e `Cache-Control` no GET completo: não exige infraestrutura nova e o navegador ou a CDN deixam de baixar a árvore quando ela não mudou.

Essas evoluções não mudam o contrato obrigatório.

## 15.1 Paginação

Se houver grande quantidade de filhos em um mesmo nível, avaliar paginação por cursor.

O índice `{ relatedId: 1, _id: 1 }` (ADR-007) apoia essa consulta.

A implementação de cursor deverá ter ordenação estável e validação dos parâmetros.

## 15.2 Limites de escopo

Esses endpoints não substituem o endpoint obrigatório.

Não implementar paginação no GET completo de maneira que altere seu contrato.

Os endpoints complementares deverão ser adicionados somente depois que os requisitos obrigatórios estiverem implementados e testados.

A necessidade deverá ser justificada e documentada.

---

# 16. Estratégia de cache

## ADR-012 — Cache

**Decisão inicial: não introduzir Redis obrigatoriamente.**

O desafio não apresenta métricas de acesso, volume ou latência que justifiquem a introdução imediata de uma camada de cache.

Primeiro implementar uma solução correta e eficiente utilizando MongoDB.

Depois realizar testes de carga e analisar o comportamento real.

## 16.1 Quando considerar Redis?

Se os testes demonstrarem:

- Alta frequência de leitura repetida.
- Custo relevante de consultas ao MongoDB.
- Latência que possa ser reduzida com cache.
- Benefício suficiente para justificar a complexidade operacional.

## 16.2 Possível estratégia futura

Cache-Aside:

1. Consultar o cache.
2. Se houver resultado, retornar.
3. Se não houver, consultar o MongoDB.
4. Armazenar o resultado no cache.
5. Retornar a resposta.

## 16.3 Cuidados necessários

- Invalidação após alterações.
- TTL.
- Consistência dos dados.
- Cache stampede.
- Falha do Redis.
- Consumo de memória.
- Estratégia de fallback para MongoDB.

Não armazenar indiscriminadamente uma árvore gigantesca em cache sem avaliar o custo.

Não implementar cache apenas para adicionar uma tecnologia ao projeto.

Se cache for necessário, a primeira opção é cache HTTP (`ETag`/`Cache-Control`, ADR-011): é stateless, funciona com várias instâncias da API e não adiciona serviço. Cache em memória do processo foi descartado porque fica inconsistente com mais de uma instância. Redis continua fora do escopo e está registrado como evolução na seção 34.1, depois do cache HTTP.

---

# 17. Organização do código

## ADR-013 — Estrutura modular

A organização deverá respeitar o boilerplate existente.

Uma estrutura de referência possível:

```text
src/
  modules/
    menu/
      controllers/
      services/
      models/
      routes/
      validation/
      types/
  shared/
    errors/
    middlewares/
    database/
  config/
  index.ts
```

Essa estrutura é uma referência, não uma obrigação de criar todos os diretórios.

A quantidade de arquivos e camadas deverá ser proporcional ao tamanho real do projeto.

**Decisão (aceita): manter a organização por camada do boilerplate**, adicionando só o necessário. A estrutura `modules/` acima foi descartada: para um único recurso, ela adiciona níveis sem benefício e se afasta da "arquitetura apresentada no boiler-plate" exigida pelo PDF.

```text
backend-desafio/src/
  app.ts                  # cria o app Express, registra rotas e middleware de erro (importado pelos testes)
  server.ts               # conecta no Mongo, aguarda Menu.init() e chama listen
  routes/menu.ts
  controllers/menu.ts
  services/menu.ts        # regras: criar com $inc no pai, excluir condicional, montar árvore
  models/menu.ts
  validation/menu.ts      # Yup strict + validação de id por regex
  middlewares/error.ts    # tradução de erros para { error: { code, message } }
  errors/app-error.ts     # erro de negócio com status e code
```

**Módulo `user` do boilerplate: removido (decisão aceita).** Ele era só o exemplo da arquitetura e não faz parte do desafio. Mantê-lo exigiria adaptá-lo às novas versões (ADR-019) e conviver com o bug do filtro `{ id }` (achado 15). O padrão que ele demonstrava (routes → validation → controller → model) é preservado no módulo `menu`. As entradas de `user` nas coleções Postman e Insomnia são substituídas pelos endpoints de menu na Fase 7.

## 17.1 Responsabilidades

**Controller**
- Receber a requisição.
- Extrair parâmetros e dados.
- Acionar o caso de uso.
- Retornar status e resposta HTTP.

**Service**
- Executar as regras de negócio.
- Validar relações que dependem de persistência.
- Coordenar operações.

**Model**
- Definir estrutura e persistência dos documentos.

**Validation**
- Validar dados recebidos.
- Rejeitar formatos inválidos.

**Middleware**
- Centralizar comportamentos transversais necessários.

## 17.2 Repository

Não criar uma camada genérica de Repository automaticamente.

Se o Mongoose já atender adequadamente à persistência, não adicionar abstração sem benefício concreto.

Uma camada de persistência poderá ser introduzida se melhorar significativamente a separação, testabilidade ou manutenção.

---

# 18. Validação e tratamento de erros

## ADR-014 — Validação e erros

A aplicação deverá validar os dados antes de executar as regras de negócio.

Recomenda-se padronizar os erros da API.

Exemplo:

```json
{
  "error": {
    "code": "INVALID_REQUEST",
    "message": "The provided data is invalid."
  }
}
```

## 18.1 Status HTTP propostos

| Situação | Status |
|---|---:|
| Cadastro realizado | 201 |
| Exclusão realizada | 200 |
| Consulta realizada | 200 |
| Dados inválidos | 400 |
| Item não encontrado | 404 |
| Conflito de negócio | 409 |
| Corpo acima do limite | 413 |
| Charset ou encoding do corpo não suportado | 415 |
| Banco indisponível (`GET /health`) | 503 |
| Erro inesperado | 500 |

Os erros internos não deverão expor stack traces, credenciais ou detalhes sensíveis ao consumidor da API.

O log interno poderá preservar informações técnicas necessárias para diagnóstico.

Não transformar qualquer erro do MongoDB em HTTP 500 sem avaliar seu significado.

## 18.2 Decisão (aceita): middleware de erro único

Com Express 5 (ADR-019), rejeições de handlers `async` chegam automaticamente ao middleware de erro. Isso resolve a queda do processo comprovada no boilerplate (achado 3) sem `asyncHandler` nem try/catch em cada controller.

Um único middleware em `middlewares/error.ts` traduz os erros:

| Origem | Status | `code` |
|---|---:|---|
| Validação Yup, id com formato inválido | 400 | `INVALID_REQUEST` |
| JSON malformado (`entity.parse.failed`) | 400 | `INVALID_REQUEST` |
| Corpo acima do limite (`entity.too.large`) | 413 | `PAYLOAD_TOO_LARGE` |
| Charset não UTF (`charset.unsupported`) ou `Content-Encoding` não suportado (`encoding.unsupported`) | 415 | `UNSUPPORTED_MEDIA_TYPE` |
| `relatedId` aponta para item inexistente | 404 | `PARENT_NOT_FOUND` |
| `DELETE` de item inexistente | 404 | `MENU_NOT_FOUND` |
| Nome duplicado (erro 11000) | 409 | `MENU_NAME_ALREADY_EXISTS` |
| Exclusão de item com filhos | 409 | `MENU_HAS_CHILDREN` |
| Qualquer outro | 500 | `INTERNAL_ERROR` |

Regras:

- A resposta é sempre JSON `{ "error": { "code", "message" } }`, em qualquer `NODE_ENV`. O handler padrão do Express devolve HTML com stack trace fora de produção (achado 13).
- A mensagem de 500 é genérica; o detalhe técnico vai só para o log.
- Rota inexistente retorna 404 `NOT_FOUND` no mesmo formato.
- Limite de corpo: `express.json({ limit: '10kb' })`, suficiente para `name` e `relatedId`.

---

# 19. Segurança

## ADR-015 — Segurança proporcional ao escopo

Implementar as proteções adequadas ao serviço, sem adicionar funcionalidades de segurança não exigidas e sem ignorar riscos básicos.

Pontos necessários:

- Validar entradas.
- Validar identificadores.
- Não expor credenciais.
- Utilizar variáveis de ambiente.
- Não versionar arquivos `.env` com segredos.
- Evitar exposição de detalhes internos nos erros.
- Definir limites razoáveis para payloads.
- Revisar dependências e vulnerabilidades.
- Configurar CORS conforme a necessidade do ambiente.
- Avaliar rate limiting caso o serviço seja exposto publicamente.

Autenticação e autorização não deverão ser inventadas como requisitos do desafio.

Caso sejam consideradas necessárias para um ambiente real, deverão ser documentadas como evolução futura.

**Decisões (aceitas em 2026-11-30):**

| Ponto | Decisão | Gatilho para mudar |
|---|---|---|
| CORS | Não configurado. Não há frontend de navegador no escopo; clientes de servidor, curl, Postman e Insomnia não passam por CORS. Sem o middleware, o navegador bloqueia leituras de outra origem, que é o padrão seguro | Um cliente de navegador em outra origem: adicionar o pacote `cors` com allowlist explícita de origens, nunca `*` nas escritas |
| Rate limiting | Não implementado. A API não é exposta publicamente neste escopo | Exposição pública: limitar no gateway ou proxy reverso; middleware (ex.: `express-rate-limit`) só se não houver gateway. Com várias instâncias, o contador precisa de armazenamento compartilhado |
| Revisão de dependências | `npm audit` no container `api` (npm 11.20, 2026-11-30): **0 vulnerabilidades** em 235 dependências (90 de produção) | Rodar a cada mudança de dependência; no CI quando houver (§34.3) |
| Limites de payload e erros | Corpo de 10 kb (C1), JSON só em UTF, erros sem stack trace (§18.2) | — |

---

# 20. Observabilidade e saúde da aplicação

## ADR-016 — Logs e Health Check

A aplicação deverá permitir identificar falhas e verificar se está operacional.

Avaliar a implementação de:

`GET /health`

O endpoint deverá informar o estado da aplicação e, se necessário, a conectividade com o MongoDB.

Logs deverão conter informações úteis para diagnóstico, sem expor dados sensíveis.

Não introduzir uma plataforma completa de observabilidade, tracing distribuído ou infraestrutura adicional sem necessidade demonstrada.

O health check do container MongoDB também deverá ser considerado no Docker Compose.

**Decisão (aceita, implementada em 2026-11-30):** `GET /health`, fora de `/api/v1` porque não faz parte do contrato do desafio; é para Docker e operação.

- 200 `{ "status": "ok", "mongo": "up" }` quando `mongoose.connection.readyState === 1` e o MongoDB responde a `db.admin().ping()`.
- 503 `{ "status": "error", "mongo": "down" }` em qualquer outro caso (desconectado, conectando, ping com erro).
- Onde: `src/controllers/health.ts`, registrado em `src/app.ts` antes do parser JSON.
- Docker Compose: o `mongo` tem healthcheck com `mongosh ping` e o `api` passou a ter healthcheck com `curl -fsS http://localhost:8000/health` (a imagem `node:26` traz `curl`).
- Verificado no stack real: com `docker compose stop mongo`, o endpoint respondeu 503 em cerca de 2 ms e o container ficou `unhealthy`; com `docker compose start mongo`, voltou a 200 sem reiniciar a API. Testes em `tests/integration/health.test.ts` (conectado e desconectado).
- Não verifica disco, memória nem dependências externas: o único recurso de que a API depende é o MongoDB.

Logs continuam em `console` (startup, órfãos da árvore e erros inesperados). Logger estruturado e métricas seguem como evolução (§34.3).

---

# 21. Testes

## ADR-017 — Estratégia de qualidade

A implementação deverá possuir testes automatizados.

## 21.0 Ferramentas de teste

### Problema

O boilerplate não possui framework de testes (`npm test` apenas executa `echo`). É preciso escolher como executar testes unitários, de integração, de contrato e de concorrência.

### Alternativas

| Opção | Vantagens | Desvantagens |
|---|---|---|
| **Vitest + Supertest** | TypeScript sem configuração extra (esbuild), rápido, API compatível com Jest, modo watch | Vitest 5 exige Node `^22.12 \|\| ^24 \|\| >=26`; não checa tipos (exige `tsc --noEmit` à parte) |
| Jest + ts-jest + Supertest | Padrão de mercado, muito conhecido | Mais configuração (ts-jest, transform), mais lento, avisos conhecidos com Mongoose |
| `node:test` nativo | Zero dependências | Ergonomia menor (mocks, matchers, relatórios), TypeScript precisa de loader |

Para o banco nos testes de integração:

| Opção | Vantagens | Desvantagens |
|---|---|---|
| **MongoDB real do Docker Compose, banco separado** (`menu_test`) | Mesmo motor e mesmos índices da execução real; nenhuma dependência extra | Exige o stack de pé; limpeza entre testes |
| mongodb-memory-server | Isolado, não precisa de container | Baixa um binário do Mongo; pode divergir da versão do container |

### Decisão (aceita, com os ajustes da Fase 0)

- **Vitest 5** como runner, com **Supertest 7** para chamadas HTTP no app Express (sem abrir porta). Versões fixadas pelo lockfile.
- Testes de integração, contrato e concorrência contra o **MongoDB do Docker Compose**, em um banco dedicado (`menu_test`, via variável de ambiente).
- **Execução sequencial de arquivos** (`fileParallelism: false` no `vitest.config.ts`). Com o paralelismo padrão, arquivos diferentes limpam o banco uns dos outros: 3 de 4 arquivos falharam no teste da Fase 0 e passaram sequencialmente (achado 9). Alternativa, se a suíte crescer: um banco por worker (`menu_test_${VITEST_POOL_ID}`).
- **Limpeza com `deleteMany`**, nunca `drop`/`dropDatabase`, que removem o índice único (achado 10).
- `await Menu.init()` no setup, para que o índice único exista antes do primeiro teste.
- Os testes rodam **dentro do container**: `docker compose exec api npm test`. Imagem `node:26` (ADR-019).
- `npm test` executa `tsc --noEmit` antes do Vitest, porque Vitest e tsx apenas removem os tipos sem checá-los.
- O app Express é exportado separado do `listen` (`app.ts` e `server.ts`), para que o Supertest importe o app sem subir o servidor.

Evidência de viabilidade (Fase 0, diretório temporário fora do repositório, já removido): Express 5.3 + Mongoose 9.13 + Yup 1.7 + Vitest 5.1 + Supertest 7.3 passaram em 3 de 3 casos (201 seguido de 409 na duplicata com processo vivo; 400 para `name` numérico; 400 em JSON para corpo malformado). Executado em Node 22.22 com mongodb-memory-server; a validação em `node:26` com o Mongo do compose fica para a Fase 1.

### Organização sugerida

```text
backend-desafio/
  tests/
    unit/          # montagem da árvore, validações, regras de exclusão
    integration/   # endpoints com MongoDB real
    contract/      # formato exato do exemplo do PDF (campos, tipos, status, submenus em folhas)
    concurrency/   # Promise.all com POSTs de mesmo nome; criação de filho x DELETE do pai
    fixtures/      # árvore do exemplo do PDF
```

**Contrato: `name`, não `nome`.** A fonte do teste de contrato é o exemplo do PDF:

1. Criar os 12 itens do exemplo do PDF pela própria API (POST), na ordem pai antes de filho, guardando os ids retornados.
2. Fazer o GET e comparar a árvore com a esperada, substituindo os ids `"1"` a `"12"` pelos ids reais. A comparação cobre chaves (`id`, `name`, `submenus`), tipos (`id` string), ordem dos irmãos e ausência de `submenus` nas folhas.

`menus-tree.json` não é usado como saída esperada: além de `nome`, tem `submenus` como objeto no item "Immortalized" (achado 5). O arquivo da Paketa não é editado; a divergência fica registrada nesta ADR. `menus-documents.json` também não é inserido diretamente, porque seus `_id` são strings numéricas incompatíveis com ObjectId (ADR-005).

### Validação

`docker compose exec api npm test` executa todas as suítes com saída verde; o relatório de entrega inclui o comando e a saída.

## 21.1 Testes unitários

Validar principalmente:

- Montagem da árvore.
- Identificação de raízes.
- Associação entre pais e filhos.
- Itens sem filhos.
- Múltiplos níveis.
- Profundidade elevada.
- Referências inválidas.
- Validações de entrada.
- Regras de exclusão.

## 21.2 Testes de integração

Validar:

- POST com dados válidos.
- POST sem nome.
- POST com nome inválido (numérico, booleano, vazio, só espaços, acima do tamanho máximo).
- POST com `relatedId` em formato inválido (inclusive o número `1` e strings de 12 caracteres).
- POST com identificador de pai inexistente.
- POST com nome duplicado (409) e `childrenCount` do pai inalterado depois da falha.
- POST com JSON malformado (400 em JSON, sem stack trace).
- GET sem registros.
- GET com múltiplas raízes.
- GET com múltiplos níveis.
- DELETE de item existente.
- DELETE de item inexistente.
- DELETE de item com filhos.
- Integridade dos dados após exclusões.

## 21.3 Testes de contrato

Garantir que:

- Os endpoints respeitem métodos e caminhos exigidos.
- Os status HTTP estejam corretos.
- Os nomes dos campos estejam corretos.
- O identificador tenha o tipo esperado.
- A árvore respeite o formato do PDF.
- Itens folha respeitem o contrato de `submenus`.

## 21.4 Testes de concorrência

Avaliar especialmente:

- Cadastros simultâneos com o mesmo nome: exatamente um 201, o resto 409.
- Criação de filhos durante tentativas de exclusão do pai: N rodadas (referência: 300) com zero órfãos ao final; em cada rodada, 409 no DELETE ou 404 no POST, nunca 200 e 201 juntos. Esse teste falhou em 300 de 300 rodadas com a abordagem "consultar e apagar" (achado 1) e é o critério de aceite da ADR-009.
- Consistência de `childrenCount` com a contagem real de filhos ao final.

Não afirmar que há garantia transacional ou serialização se isso não tiver sido implementado e testado.

---

# 22. Testes de performance

## ADR-018 — Avaliação de performance

A performance deverá ser avaliada com cenários reproduzíveis.

Conjuntos sugeridos:

- 100 registros.
- 10.000 registros.
- 100.000 registros.
- 1.000.000 de registros, caso o ambiente permita.

Também testar diferentes formatos de árvore:

- Poucos níveis e muitos filhos.
- Muitos níveis e poucos filhos.
- Múltiplas raízes.
- Distribuição mista.

## 22.1 Métricas

- Latência p50.
- Latência p95.
- Latência p99.
- Requisições por segundo.
- Uso de memória.
- Uso de CPU.
- Tempo de consulta no MongoDB.
- Tamanho da resposta.
- Erros durante o teste.

## 22.2 Ferramentas

Avaliar k6 ou ferramenta equivalente para testes de carga.

A escolha deverá considerar facilidade de reprodução e integração com o projeto.

## 22.3 Regras

Não inventar resultados.

Não apresentar estimativas teóricas como benchmarks realizados.

Todo resultado deverá indicar:

- Hardware ou ambiente.
- Configuração do MongoDB.
- Volume e distribuição dos dados.
- Número de usuários virtuais.
- Duração do teste.
- Comando utilizado.
- Resultados coletados.

Os testes deverão servir para identificar gargalos e orientar decisões, não apenas produzir números para apresentação.

Sempre que viável, executar os testes no ambiente Docker utilizado pelo projeto, documentando os recursos disponíveis.

## 22.4 Resultados (executado em 2026-11-30)

**Resumo:** o custo do GET completo cresce de forma aproximadamente linear com o número de itens, de 2,6 µs por item (10 mil) a 3,5 µs (1 milhão) numa requisição isolada, e uma instância da API atende em série. Com 10 mil itens (589 KB) o p50 é 26 ms. Com 100 mil (6,0 MB) são 289 ms e 3,4 req/s, e com 1 milhão (60,9 MB) 3,5 s e 0,29 req/s. Concorrência não aumenta a vazão: o limitador é a thread principal do Node, não o MongoDB. 0 erros em todas as execuções.

### Ambiente e método

| Item | Valor |
|---|---|
| Hardware | Notebook Intel i9-13900HX, 32 threads lógicas, 15,6 GiB RAM; WSL2 (kernel 6.6.87.2) com Docker Desktop (engine 29.8.2, Compose 5.6.0); containers sem limite de CPU ou memória |
| API | Serviço `api-bench` (perfil `bench` do compose): mesma imagem `node:26` (v26.13.1), `npx tsx src/server.ts` sem watch, `NODE_ENV=production`; heap limit do V8 4.192 MiB; express 5.3.0, mongoose 9.13.1, driver mongodb 7.9.1 |
| MongoDB | `mongo:8.0` (8.0.38) standalone, WiredTiger com cache padrão (7,3 GiB), sem flags. Banco `menu_bench`, separado de `menu` e `menu_test`, com índices `_id_` e `name_1`. O maior dataset (87 MiB) cabe no cache: as leituras são de memória |
| Gerador | `grafana/k6:2.4.0` na rede do compose, executor `constant-vus` sem pausa; 30 s por execução (60 s em 1M); 5 requisições de aquecimento no `setup` |
| Dados | `bench/seed.ts`: nomes `Menu item N` (11 a 17 caracteres), ObjectIds em ordem de criação, `childrenCount` correto. Formatos: `mixed` (10 raízes, 5 a 20 filhos por item, profundidade 2/4/5/6 para 100/10k/100k/1M), `wide` (10 raízes, todo o resto filho direto), `deep` (uma cadeia, profundidade = tamanho), `multi-root` (todos raiz) |
| Validação | O `setup` do k6 baixa o corpo, confere que é um array e conta os itens (igual ao tamanho do dataset); cada requisição medida exige 200 e o mesmo `Content-Length`. CPU e memória por `docker stats --no-stream` a cada ~2 s (100% = 1 núcleo); tempo no MongoDB por `explain("executionStats")` da consulta do GET |

`req/s` = requisições ÷ (soma das durações das iterações ÷ VUs). O `rate` nativo do k6 inclui o tempo do `setup` e subestima os casos de 1M. Comandos: README, seção "Performance". Saídas brutas: `backend-desafio/bench/results/` (fora do git).

### GET /api/v1/menu, formato `mixed`, 5 execuções por linha: mediana (mín. a máx.)

| Itens | Corpo | VUs | p50 ms | p95 ms | p99 ms | req/s | Erros | CPU API | Mem. API máx. | CPU Mongo | Explain |
|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| 10.000 | 589 KB | 1 | 26 (25–28) | 31 (29–35) | 35 (32–40) | 38 (34–39) | 0 | 113% | 301 MiB | 30% | 6 ms |
| 10.000 | 589 KB | 10 | 267 (266–272) | 373 (352–390) | 418 (393–438) | 37 (37–38) | 0 | 114% | 474 MiB | 275% | 6 ms |
| 100.000 | 6,0 MB | 1 | 289 (287–293) | 319 (317–330) | 339 (329–347) | 3,44 (3,38–3,48) | 0 | 120% | 885 MiB | 27% | 68 ms |
| 100.000 | 6,0 MB | 10 | 2.987 (2.864–3.070) | 4.160 (4.119–4.549) | 4.746 (4.459–5.162) | 3,42 (3,25–3,51) | 0 | 154% | 927 MiB | 127% | 68 ms |
| 1.000.000 | 60,9 MB | 1 | 3.472 (3.407–3.493) | 3.634* | 3.771* | 0,29 (0,28–0,29) | 0 | 123% | 1.586 MiB | 30% | 688 ms |
| 1.000.000 | 60,9 MB | 10 | 44.410 (41.329–47.265) | 49.722* | 53.603* | 0,24 (0,21–0,25) | 0 | 253% | 4.792 MiB | 20% | 680 ms |

\* 18 a 20 requisições por execução: p95 e p99 são praticamente o máximo.

Com 100 itens (1 execução): p50 de 0,85 ms e 1.049 req/s com 1 VU, e 3,69 ms e 2.370 req/s com 10 VUs. Nesse tamanho domina o custo fixo por requisição, e a vazão ainda sobe com a concorrência.

### Formatos de árvore (1 execução por célula): p50 com 1 VU / req/s com 10 VUs

| Formato | 100 | 10.000 | 100.000 | 1.000.000 |
|---|---|---|---|---|
| `mixed` | 0,85 ms / 2.370 | 28 ms / 36 | 305 ms / 3,48 | 3.526 ms / 0,25 |
| `wide` | 0,82 ms / 2.522 | 27 ms / 37 | 297 ms / 3,34 | 3.663 ms / 0,22 |
| `multi-root` | 0,97 ms / 2.352 | 26 ms / 37 | 285 ms / 4,67 | 3.652 ms / 0,24 |
| `deep` | 0,97 ms / 2.174 | 30 ms / 32 | 361 ms / 2,89 | 8.738 ms / 0,09 |

0 erros nas 32 execuções. O formato só pesa na cadeia `deep` de 1M: corpo de 72,9 MB, e `JSON.stringify` leva 2,8 s com 1M níveis de aninhamento, contra 77 ms no `mixed`.

### Escrita: POST de um filho e DELETE do mesmo item (`mixed` 100k, 5 execuções)

| VUs | POST p50 / p99 ms | DELETE p50 / p99 ms | req/s (POST + DELETE) | Erros | CPU API | CPU Mongo |
|---:|---|---|---:|---:|---:|---:|
| 1 | 0,94 / 1,88 | 0,97 / 1,96 | 921 (768–1.017) | 0 | 52% | 35% |
| 10 | 2,67 / 5,67 | 2,71 / 6,21 | 3.433 (3.030–3.510) | 0 | 105% | 115% |

Depois de ~630 mil requisições de escrita o dataset estava íntegro: 100.000 documentos, nenhum item `bench` restante, a soma de `childrenCount` igual ao número de itens com pai (99.990) e 0 pais com contador divergente. A escrita não depende do tamanho da árvore (consultas por `_id`). Com 10 VUs a API fica em ~1 núcleo, então a thread do Node também deve ser o limite aqui. Isso é inferido pelo CPU do container: não houve `top -H` nessa execução.

### Onde vai o tempo e qual é o limitador

Split em processo (`bench/split.ts`, mesma consulta, montagem, serialização e ETag do Express, sem HTTP). Não é latência:

| Dataset | fetch (consulta + BSON) | montagem | `JSON.stringify` | ETag | total | p50 HTTP 1 VU |
|---|---:|---:|---:|---:|---:|---:|
| `mixed` 10k | 17,9 ms | 8,9 ms | 1,0 ms | 0,4 ms | 28,2 ms | 26 a 28 ms |
| `mixed` 100k | 201 ms | 81 ms | 7,3 ms | 3,3 ms | 293 ms | 289 a 305 ms |
| `mixed` 1M | 1.924 ms | 1.293 ms | 77 ms | 48 ms | 3.342 ms | 3.472 ms |
| `deep` 1M | 1.880 ms | 1.364 ms | 2.822 ms | 61 ms | 6.127 ms | 8.738 ms |

- **Limitador: a thread principal do Node.** Num `top -H` dentro do `api-bench` durante uma execução não reportada (`mixed` 100k, 10 VUs), `node-MainThread` ficou entre 70 e 100% e quatro workers de GC do V8 entre 10 e 20% cada. Decodificação BSON no driver, montagem e serialização rodam todas nessa thread. Por isso 10 VUs só formam fila: a vazão fica igual à de 1 VU e a latência sobe ~10×.
- **O MongoDB não é o limitador.** O explain (`PROJECTION_SIMPLE <- FETCH <- IXSCAN` em `_id_`) leva 6, 68 e 688 ms para 10k, 100k e 1M, cerca de 20% da requisição, e o container tem núcleos livres. Do fetch de 1,9 s em 1M, ~1,2 s é transferência e decodificação BSON no cliente. Perfil de CPU (`node --cpu-prof` no split de 1M): `buildMenuTree` 33% do self time, funções de `bson` e do driver ~20%, GC 14%, espera 19%. A montagem gasta o tempo no `Map` com 1M chaves string e na alocação dos nós: `ObjectId.toString()` custa ~75 ms para 3M chamadas.
- **O gerador não é o limitador:** o k6 usou no máximo 78% de um núcleo (escrita com 10 VUs), 62% no GET de 100 itens e ~1% nos tamanhos grandes, numa máquina com 32 núcleos.
- **Memória:** cada GET de 1M leva o processo a ~1,6 GiB. Com 10 simultâneos chega a ~4,8 GiB, acima do heap limit de 4,19 GiB (o container conta também a memória fora do heap; inferido, não separado), e o GC passa a disputar CPU (253%). Concorrência maior não foi testada.

### Conclusões

- **Até ~10 mil itens o GET completo é confortável** (26 ms, 589 KB). **Com 100 mil deixa de ser razoável**: 6 MB por resposta, 289 ms e 3,4 req/s por instância. **Com 1M é inviável**: 3,5 s, 61 MB, 1,6 GiB por requisição em andamento. Entre 10k e 100k não há ponto medido. Pela linearidade observada, 100 ms corresponderiam a ~35 mil itens; isso é interpolação, não medição.
- **O próximo passo para árvores grandes é ler menos** (filhos sob demanda, ADR-011 e §34.1): a resposta passa a ser proporcional a um ramo, não à coleção. **Para leituras repetidas, o passo é não refazer o trabalho:** o Express já envia um ETag fraco e responde 304, mas o calcula a partir do corpo pronto, depois do fetch, da montagem e da serialização. O 304 economiza transferência, não CPU. Um ETag por versão gravada a cada escrita, ou a árvore pré-montada, evitaria o trabalho (§34.1).
- **Redis não se justifica por estes dados:** o banco não é o gargalo (gatilho do §34.1 não atendido).
- **Mais instâncias aumentariam a vazão** porque a API é stateless e o limite é uma thread por processo. Isso não foi medido.

### Ressalvas

- Uma máquina só: k6, API e MongoDB dividem o mesmo notebook. Os 32 núcleos ficaram com folga, e o load average foi verificado antes de cada bateria.
- WSL2 e Docker Desktop: a rede e o I/O têm uma camada de virtualização que produção não teria.
- MongoDB standalone com o dataset inteiro no cache: não mede leitura de disco nem réplica.
- Sem limite de CPU ou memória nos containers. Com um limite de memória menor, 1M com 10 VUs provavelmente falharia; isso não foi testado.
- Os números servem para comparar tamanhos e encontrar o gargalo, não como capacidade de produção.

---

# 23. Tecnologias e componentes fora do escopo inicial

Não introduzir automaticamente:

- Microsserviços.
- Kafka.
- RabbitMQ.
- Event Sourcing.
- CQRS distribuído.
- Kubernetes.
- Redis.
- Transactional Outbox.
- Soft Delete.
- Múltiplos bancos de dados.
- Repositórios genéricos.
- Frontend.
- GraphQL.
- Elasticsearch.
- Sistemas de mensageria.

Essas tecnologias não são necessariamente ruins. As que fazem sentido como evolução estão na seção 34, com o gatilho que justificaria cada uma.

Elas simplesmente não possuem justificativa suficiente no escopo atual.

Docker e Docker Compose são exceções: fazem parte do padrão de execução definido para este projeto.

Qualquer tecnologia adicional deverá apresentar:

1. Problema concreto.
2. Necessidade demonstrável.
3. Alternativa mais simples considerada.
4. Benefícios esperados.
5. Custos e riscos.
6. Como será validada.

---

# 24. Trade-offs: critérios de decisão

Toda decisão arquitetural relevante deverá ser documentada utilizando este formato.

## Problema

Qual problema estamos tentando resolver?

## Alternativas

Quais soluções foram consideradas?

## Decisão

Qual alternativa foi escolhida?

## Justificativa

Por que ela é a mais adequada ao contexto atual?

## Benefícios

O que ganhamos?

## Custos e desvantagens

O que estamos sacrificando ou tornando mais difícil?

## Validação

Como verificaremos que a escolha funciona?

Esse formato deverá ser utilizado para decisões importantes, sem criar ADRs individuais para cada detalhe trivial de implementação.

---

# 25. Plano de implementação

A implementação deverá seguir etapas controladas.

## Fase 0 — Discovery

Objetivo: compreender completamente o boilerplate e o contrato.

Atividades:

- Inspecionar estrutura.
- Mapear dependências.
- Analisar exemplos.
- Identificar ambiguidades.
- Avaliar configurações existentes.
- Planejar integração com Docker.
- Identificar riscos técnicos.

Entregáveis:

- Relatório de inspeção.
- Mapeamento das dependências.
- Análise dos exemplos.
- Identificação das ambiguidades.
- Proposta de decisões pendentes.
- Proposta de Docker Compose.

Não modificar código funcional nesta fase.

**Status: concluída em 2026-11-29.** Resultado na seção 4.4, achados na seção 31 e decisões incorporadas na versão 1.2.

## Fase 1 — Fundação e infraestrutura

**Status: concluída em 2026-11-30** (commits `50d0002`, `bf3a23b`). Imagem `node:26`, compose com healthcheck, hot reload com `tsx watch` validado no bind mount do WSL sem polling.

Objetivo: preparar o ambiente.

Atividades:

- Atualizar dependências conforme a ADR-019, versionar o `package-lock.json` (removendo-o dos `.gitignore`) e ajustar o `tsconfig.json`.
- Trocar nodemon + ts-node por `tsx watch`; criar os scripts `dev`, `typecheck` e `test`.
- Separar `app.ts` e `server.ts`; conexão com `await`, sem fallback para localhost, aguardando `Menu.init()`.
- Configurar Dockerfile (`node:26`, `npm ci`).
- Configurar docker-compose.yml (`api` + `mongo:8.0`, healthcheck, volume nomeado, `depends_on` com `service_healthy`).
- Configurar variáveis de ambiente (`MONGO_URL`, `HOST`, `PORT`) e o `.env.example`.
- Validar o hot reload no bind mount do WSL (polling, se necessário).
- Validar inicialização dos containers.
- Middleware de erro e handler de 404.
- Criar estrutura mínima de testes (`vitest.config.ts` com `fileParallelism: false`).

Critério de aceite: `docker compose up --build -d` sobe API e MongoDB saudáveis; `docker compose exec api npm test` roda typecheck e uma suíte mínima verde; o processo sobrevive a erro de banco e a JSON malformado.

## Fase 2 — Modelagem

**Status: concluída em 2026-11-30** (commit `3a43e4b`). Model com índice único `{ name: 1 }` e `childrenCount`.

Objetivo: implementar a persistência.

Atividades:

- Criar model de Menu.
- Definir identificador.
- Definir relacionamento pai-filho.
- Implementar índices.
- Implementar regras de integridade.
- Validar unicidade.

## Fase 3 — Endpoints obrigatórios

**Status: concluída em 2026-11-30** (commit `3a43e4b`). Contrato validado pelo teste de contrato com o exemplo do PDF.

Implementar:

- POST `/api/v1/menu`
- DELETE `/api/v1/menu/{id}`
- GET `/api/v1/menu`

Validar os contratos com os exemplos do desafio.

## Fase 4 — Algoritmo e leitura

**Status: concluída em 2026-11-30** (commit `3a43e4b`). Uma consulta por GET, comprovada pelo profiler do MongoDB; profundidade remedida no Node 26 (§14.4).

Objetivo: garantir que a consulta da árvore seja eficiente e correta.

Atividades:

- Implementar montagem iterativa.
- Evitar consultas N+1.
- Preservar formato JSON.
- Testar profundidade e volume.
- Analisar consumo de memória.

## Fase 5 — Melhorias complementares

**Status: parcial, por decisão** (commit `18c345d`). `GET /health` implementado (ADR-016). Endpoints progressivos, paginação, ETag por versão e Redis foram avaliados e adiados, com gatilhos na seção 34.

Somente após os requisitos obrigatórios estarem concluídos:

- Avaliar endpoints progressivos.
- Avaliar paginação.
- Avaliar health check (feito na v1.3: ADR-016).
- Avaliar logs.
- Avaliar Redis, se houver evidência.

Nenhuma melhoria poderá comprometer o contrato original.

## Fase 6 — Qualidade

**Status: concluída em 2026-11-30** (commits `d94e5da`, `18c345d`, `e0168ce`, `f7f0523`). 48 testes em 5 arquivos verdes no compose; testes de mutação; benchmark com k6 registrado na §22.4.

Atividades:

- Executar testes unitários.
- Executar testes de integração.
- Executar testes de contrato.
- Executar testes de concorrência.
- Executar benchmarks.
- Corrigir problemas encontrados.

## Fase 7 — Documentação e entrega

**Status: concluída em 2026-11-30** (commits `d25ed11`, `a726866`, `f7f0523`, `eb8a890`, `7597bc3`). README, coleções Postman e Insomnia e ADR atualizados. O guia de apresentação é local e não versionado (seção 27.1).

Entregáveis:

- Documentação técnica.
- ADRs atualizados.
- Documentação dos endpoints.
- Coleção Postman ou Insomnia.
- Instruções para execução local via Docker.
- Evidências de testes.
- Relatório de performance.
- Guia de apresentação técnica: documento pessoal de preparação, local e **não versionado** (seção 27.1).

---

# 26. Critérios de aceite

A implementação será considerada concluída quando:

1. O projeto continuar baseado no boilerplate fornecido.
2. A aplicação utilizar Node.js e TypeScript.
3. Express e MongoDB forem utilizados.
4. O projeto utilizar Docker e Docker Compose.
5. A aplicação puder ser iniciada sem instalação local de Node.js ou MongoDB.
6. Os dados do MongoDB forem persistidos em volume.
7. O projeto utilizar inglês como padrão técnico.
8. Cada item for armazenado individualmente.
9. A hierarquia suportar múltiplos níveis.
10. O POST respeitar o contrato.
11. O DELETE respeitar o contrato e a regra de integridade aprovada.
12. O GET retornar a árvore completa.
13. A estrutura JSON respeitar o exemplo oficial.
14. A regra de unicidade estiver garantida no banco.
15. Os relacionamentos forem validados.
16. Os testes automatizados estiverem passando.
17. Não houver consultas N+1 na montagem da árvore.
18. As decisões arquiteturais estiverem documentadas.
19. Não existirem afirmações de performance sem evidências.
20. A aplicação possuir instruções claras de execução.
21. A API puder ser demonstrada via Postman ou Insomnia.

---

# 27. Documentação final e preparação para entrevista

A implementação não será considerada completa apenas porque o código funciona.

É necessário compreender e documentar o funcionamento da solução.

O agente deverá preparar material que permita explicar:

## Arquitetura

- Por que monólito modular?
- Como as responsabilidades foram separadas?
- Por que não utilizar microsserviços?
- Como o Docker Compose organiza o ambiente?
- Como os containers se comunicam?

## MongoDB

- Como os itens são armazenados?
- Por que Adjacency List?
- Como funcionam os índices?
- Como a unicidade é garantida?

## Performance

- Como a árvore é montada?
- Qual a complexidade do algoritmo?
- Como evitar N+1?
- Quais são os limites de uma consulta completa?
- Quando utilizar paginação?
- Quando utilizar Redis?

## Integridade

- Como garantir que o pai exista?
- Como impedir registros inconsistentes?
- Como funciona a exclusão?
- Como tratar concorrência?

## Engenharia

- Quais trade-offs foram realizados?
- Quais alternativas foram descartadas?
- Quais limitações permanecem?
- O que seria necessário evoluir em produção?

As respostas deverão refletir a implementação real, não uma arquitetura hipotética.

## 27.1 Documento de preparação para entrevista (local, não versionado)

**Decisão:** o material de preparação é um documento pessoal do candidato. Ele é produzido ao longo da implementação e finalizado na Fase 7, mas **não entra no repositório nem em nenhum commit**.

| Item | Definição |
|---|---|
| Local | `docs/entrevista/preparacao.md` |
| Exclusão do git | `docs/entrevista/` adicionado ao `.git/info/exclude` (exclusão local, igual ao PDF). Não usar o `.gitignore`, que é versionado e revelaria o arquivo. |
| Idioma | Português do Brasil (é material de estudo, não documentação técnica do projeto; a ADR-001 continua valendo para o código e para a documentação versionada) |
| Atualização | Uma entrada a cada fase concluída, com os arquivos alterados e o motivo; consolidação final na Fase 7 |
| Verificação | Antes de cada commit, `git status` não pode listar `docs/entrevista/` |

Conteúdo mínimo:

1. **Resumo em 2 minutos:** o problema, a solução e as três peças centrais (Adjacency List com `relatedId`; uma consulta e um `Map` para a árvore; contador atômico no pai para a exclusão segura).
2. **Ficha de cada decisão** — todas as ADRs aceitas e as decisões complementares da seção 33, no mesmo formato:
   - **Decisão:** o que foi escolhido.
   - **Onde:** arquivo e linha da implementação (preenchido conforme as fases avançam).
   - **Por quê:** o problema concreto e a evidência.
   - **Alternativas descartadas** e o motivo de cada uma.
   - **Trade-off:** o que ganhamos e o que sacrificamos, dito com franqueza.
   - **Evolução futura:** o que mudaria com outra escala ou requisito, e qual sinal indicaria a hora de mudar (seção 34).
3. **Mapa do código:** caminho de uma requisição (rota → validação → controller → service → model → middleware de erro) para cada endpoint.
4. **Evidências:** comandos de teste e seus resultados, achados da Fase 0 (seção 31) e medições reais (sem números inventados, conforme §22.3).
5. **O que mudou em relação ao boilerplate e por quê:** versões (ADR-019), crash em erro async, filtro `{ id }`, remoção do módulo `user`, separação `app.ts`/`server.ts`.
6. **Perguntas prováveis e respostas curtas**, agrupadas como nesta seção 27 (arquitetura, MongoDB, performance, integridade, engenharia), mais as perguntas de trade-off:
   - Por que ObjectId se o PDF diz Number?
   - Por que unicidade global e não entre irmãos?
   - O que acontece se dois clientes apagarem o pai e criarem um filho ao mesmo tempo?
   - Por que não usar transação? Por que não `$graphLookup`?
   - Por que não Redis? Quando você colocaria?
   - Como isso escalaria para milhões de itens, como em grandes marketplaces?
   - Qual é o limite de profundidade e por quê?
   - Por que atualizar as versões do boilerplate?
   - Por que não microsserviços, Repository genérico, CQRS?
   - Como você usou IA no desenvolvimento e como validou o que ela produziu?
7. **Roadmap de evolução:** a seção 34 em formato de fala, com o gatilho de cada item. Redis, endpoint de filhos, unicidade por irmãos e os demais itens devem ser apresentados como evolução consciente, não como esquecimento.
8. **Limitações conhecidas:** a seção 31.1, com a resposta pronta para cada uma.

---

# 28. Diretrizes obrigatórias para o agente

O agente deverá seguir as regras abaixo durante todo o desenvolvimento.

## 28.1 Não inventar requisitos

O PDF oficial e o boilerplate são as fontes primárias.

Não criar regras de negócio sem justificativa.

Se houver ambiguidade, registrar e apresentar as alternativas.

## 28.2 Não alterar o contrato silenciosamente

Não modificar:

- Caminhos dos endpoints.
- Métodos HTTP.
- Nomes de campos.
- Tipos de identificadores.
- Status HTTP.
- Formato da árvore.

Qualquer alteração deverá ser justificada e aprovada.

## 28.3 Não adicionar complexidade desnecessária

Antes de introduzir qualquer biblioteca, camada ou tecnologia, responder:

- Qual problema ela resolve?
- O problema existe atualmente?
- Uma solução mais simples resolveria?
- Qual custo adicional será introduzido?

Se não houver justificativa clara, não implementar.

## 28.4 Trabalhar com autonomia controlada

O agente poderá executar autonomamente tarefas de baixo risco e decisões já definidas neste documento.

Deverá interromper e solicitar validação quando encontrar:

- Ambiguidade que altere o contrato.
- Necessidade de mudar identificadores.
- Alteração da regra de unicidade.
- Mudança no comportamento de exclusão.
- Necessidade de nova infraestrutura.
- Mudança significativa na arquitetura.
- Risco de perda ou inconsistência de dados.

## 28.5 Qualidade antes de velocidade

Não considerar uma tarefa concluída apenas porque o código foi escrito.

Cada etapa deverá possuir:

- Implementação.
- Testes.
- Validação.
- Documentação.
- Evidência de conclusão.

## 28.6 Não esconder limitações

Se uma solução possui limitações, documentá-las.

Se um benchmark não foi executado, informar.

Se determinada garantia não existe, não afirmar que existe.

## 28.7 Preservar rastreabilidade

As decisões importantes deverão estar registradas.

As alterações deverão ser rastreáveis por meio de commits claros, quando houver controle de versão disponível.

Não apagar ou substituir documentação de referência sem necessidade.

## 28.8 Manter documentação atualizada

O README deverá permanecer sincronizado com:

- Configuração Docker.
- Comandos de execução.
- Variáveis de ambiente.
- Endpoints.
- Testes.
- Decisões relevantes.

Se uma decisão aprovada mudar durante a implementação, atualizar a ADR e registrar a justificativa.

---

# 29. Definição de sucesso

O sucesso deste desafio não será medido pela quantidade de tecnologias utilizadas ou pelo tamanho da arquitetura.

Será medido por cinco dimensões:

1. **Correção:** todos os requisitos são atendidos.
2. **Simplicidade:** a solução não possui complexidade desnecessária.
3. **Eficiência:** as operações são implementadas de maneira consciente e validada.
4. **Manutenibilidade:** o código é organizado e fácil de evoluir.
5. **Defensabilidade técnica:** cada decisão pode ser explicada com argumentos e trade-offs.

O objetivo final é entregar uma solução que funcione, seja tecnicamente consistente e demonstre maturidade de engenharia.

---

# 30. Instrução final ao agente

Utilize este ADR Master v1.2 como referência central para toda a implementação do desafio técnico Paketa.

A implementação foi concluída na branch `feat/menu-api` (status por fase na seção 25). Mudanças futuras seguem o roadmap da seção 34 e exigem nova decisão registrada nesta ADR.

Não inicie a implementação funcional antes de inspecionar o boilerplate e verificar as inconsistências entre o PDF e os arquivos de referência.

Após a inspeção, apresente um relatório com as conclusões e as decisões que precisam de validação.

A proposta Docker deverá fazer parte desse relatório, considerando que o projeto deverá ser executado integralmente com Docker Compose.

O projeto deverá utilizar inglês como padrão técnico, preservando integralmente o contrato original da API.

Depois que as ambiguidades forem resolvidas, execute as fases de implementação de maneira incremental, autônoma e controlada.

Não implemente funcionalidades desnecessárias.

Não introduza tecnologias apenas para sofisticar a solução.

Não faça afirmações sem evidências.

Não considere uma tarefa concluída sem testes e validação.

A prioridade é entregar uma API correta, simples, eficiente, segura, reproduzível e fácil de defender tecnicamente em uma entrevista de Senior Software Engineer.

**A primeira entrega esperada é o relatório de Discovery. Não comece a implementação antes da validação desse relatório.**

---

# 31. Achados do Discovery e do `/interrogate` (Fase 0)

Dois revisores adversariais independentes tentaram derrubar as premissas da versão 1.1 com experimentos reais. Cada achado abaixo foi reexecutado antes de ser registrado. Ambiente: Node 22.22, express 4.22.3, mongoose 6.13.13, yup 0.32.11, typescript 4.9.5 (o que os ranges do boilerplate resolviam em 2026-11-29) e MongoDB 8.2.6 via mongodb-memory-server. Os experimentos ficaram fora do repositório.

| # | Achado | Evidência | Tratamento na v1.2 |
|---|---|---|---|
| 1 | "Consultar filhos e depois apagar" gera órfãos sob concorrência | 300 rodadas DELETE × POST: `{'200/201': 300}`, `orphans: 300` | ADR-009: contador atômico no pai |
| 2 | Transação não existe no Mongo standalone e, com replica set, não impede write skew | `Transaction numbers are only allowed on a replica set member or mongos`; `orphan: parent exists = false` | ADR-009: sem transação |
| 3 | Handler async do Express 4 derruba o processo em E11000 ou timeout de banco | `1st 201 … PROCESS EXIT code 1 … E11000` | ADR-019 (Express 5) + §18.2 |
| 4 | O exemplo de montagem da v1.1 perde todos os filhos com ObjectId (chave do `Map` por identidade) | `total docs: 4 reachable in tree: 1` | §14.2 reescrito |
| 5 | `menus-tree.json` tem `nome` e `submenus` como objeto; `menus-documents.json` não entra com ObjectId | `/1/3/6/7 submenus is object`; `Cast to ObjectId failed for value "2"` | §21.0: contrato a partir do PDF |
| 6 | `JSON.stringify` é recursivo: o limite de profundidade está na serialização | Node 22: limite entre 2.051 e 2.082 níveis; GET com 3.000 níveis dá 500 | §14.4: remedido no Node 26, sem limite até 1.000.000 de níveis; achado não se aplica ao runtime adotado |
| 7 | Yup 0.32 converte tipos; `ObjectId.isValid` aceita `1` e strings de 12 caracteres | `PASS {"name":123}`, `PASS {"name":"   "}`, `isValid(1) = true` | ADR-005/006: regex + Yup strict |
| 8 | Vitest 5 exige Node ≥ 22.12 e conflita com `@types/node` 17; Node 20 está em EOL | `engines: ^22.12.0 \|\| ^24 \|\| >=26`; `ERESOLVE` | ADR-019 |
| 9 | Um único `menu_test` com limpeza entre testes quebra com arquivos em paralelo | `3 failed \| 1 passed`; sequencial: `4 passed` | §21.0: `fileParallelism: false` |
| 10 | `drop`/`dropDatabase` removem o índice único | `after collection.drop -> ['ok'] indexes: ['_id_']` | §21.0 e ADR-007: `deleteMany` |
| 11 | Índice único que falha no build não existe e não dá erro | `init rejected …`, `count after create: 3` | ADR-006: startup aguarda `Menu.init()` |
| 12 | A v1.1 usava `MONGODB_URI`/3000; o código lê `MONGO_URL`/8000 e cai em localhost sem avisar | `grep process.env`; `ECONNREFUSED 127.0.0.1:27017` | §6.6 |
| 13 | Erros saem em HTML com stack trace fora de produção | `400 text/html … at parse (…body-parser…)` | §18.2 |
| 14 | `npm ci` impossível sem lockfile; `tsc` falha no boilerplate intacto | `EUSAGE`; `TS2403 AbortSignal` | ADR-019 |
| 15 | `delete`/`update` de user usam filtro `{ id }`, descartado pelo Mongoose 6: atinge outro documento | Apagar B removeu A (`remaining: ['B']`) | ADR-013: módulo `user` removido; o menu filtra sempre por `_id` |

Testado sem problema: Mongoose 6.13 funciona com mongod 8.2; 20 POSTs concorrentes logo após o boot geram um único documento (o Mongoose espera o `init` do índice).

Não testado na Fase 0 (fica para a Fase 1): hot reload em bind mount no WSL, healthcheck do compose, volumes, imagem `node:26` e MongoDB 9.0.

## 31.1 Limitações conhecidas aceitas

- `relatedId` numérico é rejeitado (ADR-005), apesar do "Number" do PDF.
- Profundidade da resposta do GET limitada por memória e tamanho da resposta, não pela serialização (medido no Node 26 até 1.000.000 de níveis; §14.4). Trocar a versão do Node exige medir de novo.
- Queda do processo entre o incremento do contador e a criação do filho, ou entre a exclusão do filho e o decremento no pai, deixa `childrenCount` maior que o real: o pai não pode ser excluído, mas nenhum filho fica órfão (ADR-008/009).
- O GET completo carrega toda a coleção em memória; o caminho de escala é a ADR-011 e a seção 34. Medido (§22.4): 100 mil itens = 6 MB e 289 ms por resposta; 1 milhão = 61 MB, 3,5 s e ~1,6 GiB no processo por requisição em andamento.

---

# 32. Versões das tecnologias

## ADR-019 — Atualização das dependências do boilerplate

### Problema

As versões do boilerplate (2022) têm problemas concretos: o Node 20 recomendado na v1.1 está em EOL desde 2026-04-30, Express 4 que derruba o processo em erro async (achado 3), Mongoose 6 fora de suporte, TypeScript 4.9 que não lê os tipos atuais (achado 14), Vitest 5 incompatível com o `@types/node` 17 (achado 8) e builds não reproduzíveis sem lockfile.

### Decisão (aceita)

Atualizar para as versões atuais, mantendo a **arquitetura** do boilerplate (routes → validation → controller → model). O PDF exige a arquitetura, não as versões.

| Item | Boilerplate | Decisão | Problema que resolve |
|---|---|---|---|
| Node (imagem) | contributing pede ≥ 14 | `node:26` (LTS ativa desde 2026-10-28; fallback `node:24`) | EOL do Node 20; requisito do Vitest 5 |
| Express | ^4.17 | 5.3.x | Erros async chegam ao middleware de erro (achado 3), sem `asyncHandler` |
| Mongoose | ^6.2 | 9.13.x | Versão suportada; conexão com `await` em vez de callback |
| Yup | ^0.32 | 1.7.x | `strict()` confiável e tipos melhores (achado 7) |
| TypeScript | ^4.5 | 7.0.x | Lê os tipos atuais; compilador nativo |
| Execução em dev | nodemon + ts-node | `tsx watch` | ts-node quebra com TS 7 (`Cannot read properties of undefined (reading 'fileExists')`); tsx funcionou |
| Checagem de tipos | — | `tsc --noEmit` no `npm test` | tsx e Vitest não checam tipos |
| Testes | — | Vitest 5.1.x + Supertest 7.3.x | §21.0 |
| MongoDB | — | `mongo:8.0` | Major estável com suporte longo; 9.0 só após validação com Mongoose 9 |
| dotenv | ^16 | 18.x | Mantém a convenção do boilerplate |
| Lockfile | ignorado | versionado | `npm ci` e builds reproduzíveis |

`tsconfig.json`: `module`/`moduleResolution` `nodenext`, `target` recente, `strict: true` (já existente) e `skipLibCheck: true`, porque sem ele o `tsc` acusa falta de tipos em dependências de terceiros.

### Custos

- Mais mudanças de configuração na Fase 1 (scripts, tsconfig, `.gitignore`, conexão).
- Diferença em relação ao boilerplate original, que precisa ser explicada na entrevista; cada linha da tabela acima tem um problema concreto como justificativa.

### Validação

Fase 0: a combinação Express 5.3 + Mongoose 9.13 + Yup 1.7 + Vitest 5.1 + Supertest 7.3 + TypeScript 7.0 passou em 3 de 3 casos num diretório temporário fora do repositório (Node 22.22; removido após o registro). Fase 1: repetir dentro da imagem `node:26` com o Mongo do compose, verificar `tsc --noEmit` sem erros e hot reload funcionando.

---

# 33. Decisões complementares (aceitas em 2026-11-29)

Decisões menores que não justificam uma ADR própria, mas que podem ser perguntadas na entrevista.

| # | Decisão | Por quê | Trade-off | Evolução |
|---|---|---|---|---|
| C1 | `name` com no máximo 100 caracteres; corpo da requisição limitado a 10 kb | Limita payload e tamanho de entrada no índice único (§19, "limites razoáveis para payloads"). Um nome de menu real cabe com folga | Um nome legítimo acima de 100 caracteres seria rejeitado | Ajustar o limite se houver requisito de produto |
| C2 | DELETE responde 200 com `{ "id": "<id>" }` | O PDF só exige o status. Devolver o id segue o padrão do boilerplate (`create`/`delete` de `user` respondiam `{ id }`) e confirma ao cliente o que foi removido | Alternativa 204 sem corpo seria mais "REST puro", mas violaria o 200 do PDF | — |
| C3 | Pai inexistente no POST retorna 404 `PARENT_NOT_FOUND` | O recurso referenciado não existe; o `code` deixa claro que é o pai, não a rota. Está na tabela de status da §18.1 | Há quem prefira 422 (entidade válida, mas semanticamente impossível). 404 é mais simples e já estava previsto | Trocar para 422 é uma linha no mapeamento de erros |
| C4 | `relatedId` ausente ou `null` cria item principal | Clientes costumam enviar `null` explicitamente; tratar os dois casos igual evita um 400 sem valor. No banco, `{ relatedId: null }` encontra os dois | Duas representações de "sem pai" na entrada | — |
| C5 | Módulo `user` do boilerplate removido | Não faz parte do desafio, tinha o bug do filtro `{ id }` (achado 15) e exigiria adaptação às novas versões. O padrão de arquitetura continua no módulo `menu` | Perde-se o exemplo original; ele continua no histórico do git | — |

---

# 34. Evoluções futuras (fora do escopo, documentadas de propósito)

Cada item abaixo foi **considerado e conscientemente adiado** (princípios KISS e YAGNI, §3). A coluna "Gatilho" diz qual sinal concreto justificaria implementar. Na entrevista, a resposta padrão é: "não fiz porque o problema ainda não existe neste escopo; eu faria quando [gatilho], desta forma, com este custo".

## 34.1 Leitura e escala

| Evolução | O que é | Gatilho | Custo / risco |
|---|---|---|---|
| **Cache HTTP (`ETag` + `Cache-Control`)** | O GET devolve um hash da árvore; o cliente ou a CDN reenviam o hash e recebem 304 se nada mudou | Leituras repetidas do mesmo menu, que muda pouco | Baixo: stateless, sem serviço novo. O Express já envia um ETag fraco calculado do corpo e responde 304, mas só depois de ler, montar e serializar a árvore (§22.4). Para poupar CPU, o ETag precisa vir de uma versão incrementada a cada escrita |
| **Endpoint de filhos sob demanda** (`GET /api/v1/menu/{id}/children`, raízes) | Carrega a árvore por partes, como os menus de grandes marketplaces | Árvore grande demais para uma resposta só (medido em §22.4: com 100 mil itens, 6 MB e 289 ms por GET), ou clientes que só precisam de um ramo | Baixo: índice `{ relatedId: 1, _id: 1 }` (ADR-007). Mais chamadas por navegação |
| **Paginação por cursor nos filhos** | `?after=<id>&limit=N`, usando o mesmo índice | Um item com milhares de filhos diretos | Baixo. Cursor por `_id` é estável |
| **Redis (cache-aside)** | Guarda a árvore serializada; invalida a cada escrita | Testes de carga (§22) mostrarem que o MongoDB é o gargalo **depois** do cache HTTP, com várias instâncias da API. Na medição de §22.4 o gargalo foi o Node, não o MongoDB | Médio: serviço novo, invalidação, stampede, fallback se o Redis cair (§16.3). Por isso vem depois do cache HTTP |
| **Árvore pré-montada (snapshot)** | A cada escrita, gerar e guardar a árvore pronta; o GET só lê | Leitura muito maior que escrita e árvore cara de montar | Médio: consistência eventual e regeneração a cada escrita |
| **Réplicas de leitura do MongoDB** | GET lê de secundários | Volume de leitura que um nó não sustenta | Médio: replica set, leitura possivelmente desatualizada |
| **Serialização em streaming** | Envia a árvore em partes, sem montar a resposta inteira em memória | Respostas grandes demais para a memória da API (no Node 26 a profundidade já não é o limite; §14.4) | Médio: código próprio de serialização |

## 34.2 Modelo e regras de negócio

| Evolução | O que é | Gatilho | Custo / risco |
|---|---|---|---|
| **Unicidade entre irmãos** | Índice `{ relatedId: 1, name: 1 }` no lugar de `{ name: 1 }` | Produto quer o mesmo nome em ramos diferentes ("Acessórios" em várias categorias), como em marketplaces | Baixo: troca de índice, com migração se já houver dados |
| **Ordem manual dos itens** | Campo `position` por irmão | Produto quer controlar a ordem do menu, não a ordem de criação | Médio: reordenar exige atualizar vários irmãos; índice `{ relatedId: 1, position: 1 }` |
| **Editar e mover itens** (`PATCH /api/v1/menu/{id}`) | Renomear ou trocar de pai | Requisito de edição | Médio: mover exige impedir ciclos (um item não pode virar filho do próprio descendente) e ajustar `childrenCount` dos dois pais |
| **Exclusão em cascata opcional** | `DELETE ...?cascade=true` | Requisito de apagar subárvores | Médio: precisa de transação ou de marcação prévia para não deixar órfãos; risco de apagar muito por engano |
| **Soft delete e auditoria** | `deletedAt`, histórico de quem mudou o quê | Necessidade de recuperar itens ou de rastreabilidade | Médio: todas as consultas passam a filtrar excluídos; índices parciais |
| **Materialized Path** | Guardar o caminho (`/1/3/6`) em cada item | Consultas frequentes de "todos os descendentes de X" | Alto: mover um item reescreve o caminho de toda a subárvore |
| **Nomes multi-idioma** | `name` por idioma | Site em mais de um idioma | Médio: muda o contrato (seria uma v2 da API) |
| **Reconciliação do `childrenCount`** | Job que recalcula o contador a partir dos filhos reais | Ocorrência da limitação de §31.1 (contador maior que o real após queda do processo) | Baixo: uma agregação `$group` por `relatedId` |

## 34.3 Operação, segurança e qualidade

| Evolução | O que é | Gatilho | Custo / risco |
|---|---|---|---|
| **Autenticação e autorização nas escritas** | POST e DELETE só para administradores | Exposição pública da API | Médio. Fora do escopo por regra do §19 |
| **Rate limiting** | Limite de requisições por cliente (decisão atual no ADR-015) | Exposição pública | Baixo no gateway ou com middleware |
| **CORS com allowlist** | Pacote `cors` liberando só as origens conhecidas (decisão atual no ADR-015) | Cliente de navegador em outra origem | Baixo |
| **Idempotência no POST** | Header `Idempotency-Key` | Clientes que repetem requisições por timeout | Médio: guardar chaves por um tempo |
| **Logs estruturados e métricas** | Logger JSON (ex.: pino), métricas de latência e erro. O `GET /health` com status do banco já existe (ADR-016) | Ambiente de produção com monitoramento | Baixo a médio. Tracing distribuído só com mais de um serviço |
| **Imagem de produção** | Dockerfile multi-stage com `tsc` e só dependências de runtime | Deploy real | Baixo. Hoje a imagem é de desenvolvimento (§6.4) |
| **CI** | Pipeline rodando typecheck, testes e `npm audit` a cada push | Mais de uma pessoa no código | Baixo |
| **Documentação OpenAPI** | Contrato da API em arquivo versionado | Consumidores externos | Baixo |
| **Testes de carga contínuos** | k6 (§22; harness em `backend-desafio/bench/`) no pipeline | Antes de decidir sobre Redis ou réplicas | Médio: ambiente estável para medir |
| **Escala horizontal da API** | Várias instâncias atrás de um balanceador | Uma instância não sustentar a carga | Baixo: a API já é stateless; não há cache em memória que fique inconsistente |
