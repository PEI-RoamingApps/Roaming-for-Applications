# Princípios de Interface — Dashboards OpenOP

Guia comum às três dashboards do MVP:

| Issue | Dashboard | Utilizador |
|---|---|---|
| 8.1 (#29) | Operator Resource Monitoring | Operador |
| 8.2 (#30) | Developer Application Monitoring | Application Developer |
| 8.3 (#31) | Federation Management | Operador |

Baseia-se nos princípios da cadeira de Interação Humano-Computador (UA): as 10 heurísticas de Nielsen,
as 8 regras de ouro de Shneiderman, a Gestalt, as regras de layout e de cor e os métodos de avaliação.
Cada regra indica o princípio de onde vem, entre parênteses retos. Quando há um exemplo na 8.1, aponta
para o ficheiro.

As regras marcadas **[obrigatório]** entram na checklist de PR (secção 13). As outras são
recomendações.

---

## 1. Utilizadores e tarefas

Desenho centrado no utilizador: cada ecrã existe para responder a uma pergunta de um utilizador
concreto. Antes de criar uma página, escreve qual é a pergunta.

### Personas

**Operador (8.1, 8.3).** Técnico de infraestrutura na operadora e conhece Kubernetes. Abre a
dashboard para perceber se há problemas e onde estão. Quer chegar ao problema em segundos e só
depois ver o detalhe técnico.

**Developer (8.2).** Programador de uma empresa que faz deploy de aplicações em várias operadoras.
Não conhece a infraestrutura da operadora nem tem de conhecer. Quer saber se a sua aplicação está a
correr, onde, quanto consome e, se algo falhou, o que deve fazer.

### Pergunta principal por página

| Dashboard | Página | Pergunta a que tem de responder em menos de 5 s |
|---|---|---|
| 8.1 | Overview | "A minha infraestrutura está bem? Quanta capacidade me resta?" |
| 8.1 | Zones | "Há alguma zona sobrecarregada? Qual?" |
| 8.1 | Zone detail | "Porque é que esta zona está assim? Que nodes e workloads pesam mais?" |
| 8.1 | History | "Como evoluiu o uso? Está a crescer?" |
| 8.2 | Applications | "As minhas aplicações estão a correr? Alguma falhou?" |
| 8.2 | Application detail | "Onde corre, quanto consome, o que aconteceu no último deploy?" |
| 8.3 | Partners | "Os meus parceiros estão disponíveis? Alguma federação tem problemas?" |
| 8.3 | Partner detail | "O que partilho com este parceiro, quanto usa e dentro de que limites?" |

**[obrigatório]** A resposta à pergunta principal está no topo da página, à esquerda, sem fazer
scroll. *[Layout: os olhos começam no canto superior esquerdo]*

> Contraexemplo (8.1): a Overview põe em destaque "Monitored service instances" e diz
> explicitamente que a capacidade não é mostrada (`frontend/src/pages/OverviewPage.tsx:195,224`).
> O operador não consegue responder a "quanta capacidade me resta?".

---

## 2. Estrutura e layout

### 2.1 Modelo de página **[obrigatório]**

Todas as páginas das três dashboards seguem a mesma estrutura, de cima para baixo:

1. **Cabeçalho**: título, contexto (operador, zona ou aplicação), estado dos dados e um botão de
   atualizar (ver 5.3 e 9.1).
2. **Barra de filtros**, se a página os tiver (ver 8).
3. **Indicadores-chave (KPIs)**: no máximo 4 a 6. *[Memória de curto prazo: 7±2]*
4. **Visualização principal**: o gráfico ou heatmap que responde à pergunta da página.
5. **Detalhe**: tabelas, ordenáveis e filtráveis.
6. **Informação técnica**: IDs, timestamps de amostra, cobertura e fonte, dentro de uma secção
   "Technical details" fechada por omissão.

*[Shneiderman: consistência. Nielsen #4: consistência e normas. Nielsen #8: design minimalista]*

### 2.2 Do geral para o detalhe

Visão geral primeiro, depois zoom e filtro, e só depois o detalhe a pedido. Cada KPI e cada célula
do heatmap são **clicáveis** e levam ao detalhe correspondente.

### 2.3 Agrupamento e espaço

- Informação relacionada fica junta e dentro do mesmo cartão (Gestalt: proximidade e região
  comum). CPU e memória aparecem sempre lado a lado e pela mesma ordem: CPU primeiro, depois
  memória, depois armazenamento, depois rede.
- O espaço em branco serve para separar grupos. Evitar linhas e caixas a mais.
- Uma célula de tabela mostra **um valor principal** e, no máximo, uma linha secundária.

> Contraexemplo (8.1): cada célula da tabela de nodes tem cerca de 10 valores e 3 a 5 timestamps
> (`frontend/src/components/ZoneNodeMonitoring.tsx:210-264`).

---

## 3. Linguagem

*[Nielsen #2: correspondência entre o sistema e o mundo real]*

- **[obrigatório]** Os textos da interface estão em inglês, como o resto do portal, e usam termos do
  domínio do utilizador, não da implementação.
- Usar o mesmo termo para o mesmo conceito nas três dashboards (ver o glossário).
- Frases curtas. Sem siglas internas ("SRM", "OEG", "FM", "EWBI", "control path").
- O developer (8.2) **nunca** vê termos de Kubernetes: pod, node, namespace, requests ou limits.
  O operador pode vê-los no detalhe técnico.

### 3.1 Glossário comum

| Conceito | Texto na interface | Definição (para tooltip) | Evitar |
|---|---|---|---|
| Capacidade física | **Capacity** | Total resources of the nodes. | — |
| Capacidade utilizável | **Allocatable** (só operador) | Capacity minus what Kubernetes reserves for the system. | — |
| Soma dos *requests* | **Reserved** | Resources guaranteed to running workloads. | "Pod-spec requests" |
| Allocatable − Reserved | **Available** | Resources that can still be reserved by new workloads. | "Estimated unrequested allocatable" |
| Uso medido | **Used** | Resources actually being consumed (measured). | "Usage" e "consumption" ao mesmo tempo |
| Grupo de instâncias por aplicação | **Application** | — | "Inventory group", "service specification group" |
| Instância em execução | **Instance** | — | "Service instance", "monitored service instance" |
| Instância de parceiro a correr cá | **Partner instance** | An instance deployed here by a federation partner. | "Confirmed incoming federated instance" |
| Instância nossa a correr num parceiro | **Remote instance** | — | "Outgoing federated instance" |
| Armazenamento efémero | **Temporary storage** | Disk space used by workloads that is lost on restart. | "Ephemeral storage" (no texto principal) |
| Cluster / control path | **Cluster** | — | "Control path", "adapter" |
| Estado de ciclo de vida | **Status** | — | "Lifecycle" |
| Qualidade dos dados | ver 5.1 | — | "Scope Current · Usage Current" |

Esta é a mesma tríade do texto da issue #29: utilizados (**Used**), reservados (**Reserved**) e
disponíveis (**Available**). **[obrigatório]** Qualquer ecrã que mostre capacidade usa estas palavras
com estas definições.

---

## 4. Números, unidades e tempo

### 4.1 Unidades **[obrigatório]**

| Grandeza | Unidade | Formato | Exemplo |
|---|---|---|---|
| CPU | vCPU | 1 casa decimal, ou 2 se < 1 | `12.5 vCPU`, `0.25 vCPU` |
| Memória | GiB | 1 casa decimal. Mostrar MiB só se todos os valores do mesmo conjunto forem < 1 GiB | `7.8 GiB` |
| Armazenamento | GiB / TiB | 1 casa decimal | `120.4 GiB` |
| Rede (taxa) | MB/s | 1 casa decimal | `3.2 MB/s` |
| Percentagem | % | inteiro; 1 casa decimal só abaixo de 1% | `87%` |

- Numa coluna de tabela ou num eixo de gráfico, **todas as linhas usam a mesma unidade**. Escolhe-se
  a unidade a partir do maior valor. *[Nielsen #4]*
- Nunca usar `mCPU` na interface. A conversão de millicores é feita num único sítio (`lib/format.ts`).

> Contraexemplo (8.1): `formatCpu` devolve `mCPU` e `formatBytes` mistura GiB, MiB e KiB na
> mesma coluna (`frontend/src/lib/liveMonitoring.ts:131-141`). Ao mesmo tempo, `metrics.ts:7` usa
> `vCPU`.

### 4.2 Números em contexto

Um número absoluto sozinho não diz se é bom ou mau. Mostrar sempre que possível:

- **Uso face à capacidade**: `9.2 / 16 vCPU (58%)`, com uma barra.
- **Tendência**: `▲ 12% vs. previous 24 h`, com seta **e** texto.
- **Peso no total**: `31% of operator usage`.

### 4.3 Alinhamento **[obrigatório]**

- Números alinhados **à direita** nas tabelas, com `font-variant-numeric: tabular-nums`, para que
  as casas decimais fiquem alinhadas. *[Layout: números à direita]*
- Texto alinhado à esquerda.

> Contraexemplo (8.1): a classe `.numeric-cell` existe mas nunca é usada
> (`frontend/src/index.css:458`). Todas as células ficam com `text-align: start`.

### 4.4 Tempo

- **[obrigatório]** Usar **um único fuso horário** em toda a aplicação: **UTC**, sempre com o
  sufixo "UTC". Escolhemos UTC e não a hora local porque o History já trabalha em UTC (inputs,
  tabelas, eixos) e porque os operadores comparam dados com parceiros de outros países. Usar o
  componente `UtcTime` (`frontend/src/components/UtcTime.tsx`): forma compacta ("17:30 UTC") nas
  linhas de estado, completa nas tabelas, e a data completa sempre no tooltip.

> Contraexemplo (8.1): `frontend/src/components/HistoricalMonitoring.tsx:216-238` (UTC) e
> `MonitoringStatus.tsx:33` (hora local).

---

## 5. Estado do sistema e qualidade dos dados

*[Nielsen #1: visibilidade do estado do sistema]*

### 5.1 Vocabulário único de estados **[obrigatório]**

As três dashboards usam só estes estados, sempre com **ícone + texto + cor**:

| Estado | Quando | Ícone | Cor |
|---|---|---|---|
| **Up to date** | Última resposta com sucesso e dados completos | ● | neutro/verde |
| **Partial data** | Alguns workloads ou nodes sem medição | ◐ | âmbar |
| **Stale** | O último refresh falhou e mostram-se os dados anteriores | ⏱ | âmbar |
| **Unavailable** | Não há dados nenhuns | ○ | cinzento |
| **Loading** | Primeiro carregamento | skeleton | — |

### 5.2 Dados parciais

- **[obrigatório]** Quando há dados parciais, **mostrar o valor** com o badge *Partial data* e o
  tooltip "Based on 3 of 4 workloads". Não substituir o valor por "Unavailable".
- A cobertura ("3/4 measured") **só aparece quando está incompleta**. Quando está completa, não se mostra.

> Contraexemplo (8.1): `verifiedMetric` devolve `null` se faltar um único workload
> (`frontend/src/lib/liveMonitoring.ts:117-125`). Por causa disso, a nota de cobertura aparece por baixo de cada
> valor (`OverviewPage.tsx:39`, `MonitoredApplications.tsx:129`).

### 5.3 Frescura

- O cabeçalho da página mostra **um** indicador: `Updated 2 min ago · Up to date`.
- As dashboards atualizam-se sozinhas (30 s na Overview e nas Zones, 60 s nas restantes), com
  pausa quando o separador não está visível. O botão manual existe na mesma.

### 5.4 Estados vazios

Um estado vazio explica a razão e o que se pode fazer. Por exemplo: "No applications deployed
yet. Deploy one from the Applications page." e não só "No data".

---

## 6. Cor

*[Regras de cor: parcimónia, daltonismo, nunca só a cor, contraste]*

### 6.1 Regras **[obrigatório]**

- **A cor nunca é o único indicador.** Há sempre texto, ícone ou forma a acompanhar.
- Contraste ≥ 4.5:1 para texto e ≥ 3:1 para elementos gráficos (WCAG AA).
- No máximo 5 cores de categoria por gráfico.
- A interface é neutra (cinzentos). A cor fica reservada para **estado** e para **séries de dados**.

### 6.2 Paleta semântica de estado

Igual nas três dashboards:

| Significado | Uso | Base Tailwind |
|---|---|---|
| Normal | utilização < 80%, parceiro disponível, deploy ativo | `emerald` |
| Elevated / Warning | 80–90%, dados parciais, stale | `amber` |
| High / Critical | ≥ 90%, falha, parceiro indisponível | `red` |
| Unknown / Inactive | sem dados, terminado | `zinc` |
| Info / ação primária | botões, links | `blue` (`#315be8`) |

Os limites 80/90 são os de `VITE_MONITORING_PRESSURE_ELEVATED` e `VITE_MONITORING_PRESSURE_HIGH`
(`frontend/src/lib/liveMonitoring.ts:91-97`). **[obrigatório]** São os mesmos em toda a
aplicação, incluindo no heatmap e nos alertas da 6.2.

### 6.3 Cores das séries

Cada métrica tem **sempre a mesma cor** em todos os gráficos
(`frontend/src/lib/historicalMonitoring.ts:34-38`):

| Métrica | Cor | Contraste com branco |
|---|---|---|
| CPU | `#315be8` | 5.5:1 |
| Memory | `#7769b4` | 4.7:1 |
| Temporary storage | `#057d66` | 5.1:1 |
| Network receive | `#087daf` | 4.6:1 |
| Network transmit | `#a44a17` | 5.9:1 |

Atenção: CPU e Network receive são ambos azuis, com contraste entre si de apenas 1.2:1. Não podem
aparecer juntos no mesmo gráfico sem outro tipo de distinção (tracejado ou marcadores diferentes).

### 6.4 Heatmap

Escala **sequencial de uma só cor** (do claro ao escuro), não arco-íris. Cada célula mostra a
percentagem em texto, e a legenda indica os limites 80% e 90%.

---

## 7. Visualizações

| Para mostrar… | Usar | Não usar |
|---|---|---|
| Evolução no tempo | Linha, com eixo de tempo e unidades nos eixos | Barras para séries longas |
| Used / Reserved / Capacity | Barra horizontal empilhada (bullet bar) | Gauge circular, pie |
| Comparar zonas ou nodes | Heatmap (zona × recurso) ou barras ordenadas | Vários pies |
| Top consumidores | Barras horizontais ordenadas, top 5 com "View all" | Tabela sem ordenação |
| Valor exato | Tabela | — |

**[obrigatório]**
- Todos os gráficos têm título, unidades nos eixos e uma tabela de dados alternativa ("View data"),
  como já existe em `frontend/src/components/ResourceCharts.tsx:353-367`.
- Os gráficos que se comparam lado a lado partilham a mesma escala no eixo Y.
- Lacunas nos dados aparecem como lacunas e não são interpoladas. A 8.1 já faz isto bem.

---

## 8. Filtros e navegação

*[Nielsen #6: reconhecer em vez de lembrar. Nielsen #3: controlo e liberdade. Shneiderman: o
utilizador controla]*

- **[obrigatório]** Há uma barra de filtros global por dashboard, com os mesmos controlos e a mesma
  posição em todas as páginas:
  - 8.1: Zone · Application · Developer · Period
  - 8.2: Application · Operator · Zone · Period
  - 8.3: Partner · Status · Period
- Os filtros ativos aparecem como *chips* removíveis e há um botão "Clear all".
- Os filtros e o período ficam guardados no **URL** (ex.: `#/zones?period=24h&zone=…`). Assim
  sobrevivem a um refresh e podem ser partilhados.
- O período é escolhido com presets (`1h`, `24h`, `7d`, `30d`) e um "Custom". O mesmo componente é
  usado em todas as páginas.
- Uma página de detalhe mostra sempre o caminho de volta (breadcrumb: `Zones › Zone A`).
- A barra lateral tem os mesmos itens e a mesma ordem em todas as dashboards. O item ativo é
  indicado por cor **e** forma (barra lateral ou negrito).

---

## 9. Ações, feedback e erros

### 9.1 Ações consistentes **[obrigatório]**

- Cada ação tem **um nome e um estilo**: "Refresh" é sempre um botão secundário no cabeçalho da
  página.
- Só há um botão primário por ecrã.
- Os alvos clicáveis têm pelo menos 44 × 44 px. A 8.1 já cumpre isto (`.primary-button`).

> Contraexemplo (8.1): "Refresh", "Refresh zones" e "Refresh zone", com estilos primário e de texto
> misturados (`frontend/src/pages/LiveZoneDetailsPage.tsx:65-72,132-142`).

### 9.2 Feedback de tempo de resposta

| Duração | Feedback |
|---|---|
| < 1 s | nenhum |
| 1–10 s | spinner/skeleton no componente |
| > 10 s | progresso + possibilidade de cancelar |

### 9.3 Ações com consequências (8.3)

As ações de gestão da 8.3 (remover parceiro, cancelar subscrição de zona, alterar agreement) seguem
estas regras. *[Shneiderman: prevenir erros, ações reversíveis]*

- Confirmação com o **nome do objeto** e a **consequência**: "Unsubscribe from Zone Lisbon-1?
  3 running remote instances will be stopped."
- O botão de confirmação diz a ação ("Unsubscribe") e não "OK".
- Sempre que possível, desfazer em vez de confirmar.
- Os formulários validam enquanto se escreve e indicam o formato esperado (ex.: quotas em vCPU / GiB).

### 9.4 Mensagens de erro **[obrigatório]**

*[Nielsen #9: ajudar a reconhecer, diagnosticar e recuperar de erros]*

O formato é **o que aconteceu + porquê (se se souber) + o que fazer**, em linguagem simples e sem
códigos HTTP.

| Mau | Bom |
|---|---|
| "The local operator identity is ambiguous." | "We couldn't identify your operator account, so totals can't be shown. Contact the platform administrator." |
| "Request failed with status 409" | "This partner already has an active federation. Open it from the Partners list." |

**Nível de detalhe por utilizador**, a mesma regra da issue 6.2:
- **Developer (8.2)**: mensagem genérica e uma ação ("Deployment failed in Operator X. Try again or
  contact the operator.").
- **Operador (8.1, 8.3)**: mensagem + "Technical details" expansível, com o código, o componente e o
  detalhe técnico.

---

## 10. Alertas

Ligação com a issue 6.2 (Alerting system), que alimenta a 8.2 ("Alertas de falhas e consumo elevado")
e a 8.3 ("Alertas de indisponibilidade").

- Três severidades: **Critical** (vermelho), **Warning** (âmbar) e **Info** (azul). Cada uma tem
  ícone e texto, como em 6.1.
- Os alertas ativos aparecem num ícone de sino no cabeçalho, com um contador, e numa página de
  alertas com filtros.
- Cada alerta diz **o quê**, **onde** (com link direto para a zona, aplicação ou parceiro), **desde
  quando** e **o que fazer**.
- O operador pode marcar um alerta como visto (acknowledge). Os alertas repetidos são agrupados e não
  duplicados.
- Nada de pop-ups modais para alertas.

---

## 11. Acessibilidade

A 8.1 já faz isto bem. Manter nas três dashboards:

- Skip link e foco movido para o conteúdo ao navegar (`frontend/src/App.tsx:29-30,97`).
- Tudo funciona com o teclado, e o foco é sempre visível.
- `aria-live`/`role="status"` nas mudanças de estado.
- Os gráficos SVG têm `<title>`/`<desc>` e uma tabela alternativa.
- O HTML é semântico: `<table>` com `<th scope>` e `<dl>` para pares de label e valor.

---

## 12. Avaliação

*[Métodos de avaliação de usabilidade]*

1. **Avaliação heurística**: 3 a 5 avaliadores, cada um sozinho, que depois juntam os problemas.
   Cada problema leva a heurística violada e a gravidade de 0 a 4. Fazer antes e depois das alterações.
2. **Cognitive walkthrough** sobre as tarefas da tabela da secção 1. Em cada passo, perguntar: o
   utilizador sabe o que fazer? Vê o controlo? Percebe o feedback?
3. **Teste com utilizadores**: 3 a 5 colegas que não desenvolveram a dashboard. Fazem as tarefas da
   secção 1, medimos o tempo e a taxa de sucesso e aplicamos o **SUS** no fim. O objetivo é
   SUS ≥ 68 (a média); ≥ 80 é bom.
4. Registar os resultados em `docs/usability-evaluation.md`, para o relatório.

---

## 13. Checklist de PR

Copiar para a descrição de cada PR que mexa na interface:

```markdown
### Checklist de interface (docs/ui-principles.md)
- [ ] A pergunta principal da página está respondida no topo, à esquerda (§1)
- [ ] A página segue o modelo cabeçalho → filtros → KPIs → visualização → detalhe (§2.1)
- [ ] Os termos seguem o glossário; nenhum termo interno no texto principal (§3)
- [ ] Unidades: vCPU / GiB / MB/s, a mesma unidade por coluna, sem mCPU (§4.1)
- [ ] Números alinhados à direita, tabular-nums (§4.3)
- [ ] Um único fuso horário (§4.4)
- [ ] Os estados usam o vocabulário único com ícone + texto + cor (§5.1)
- [ ] Os dados parciais mostram o valor + badge e não "Unavailable" (§5.2)
- [ ] A cor nunca é o único indicador; contraste AA; limites 80/90 (§6)
- [ ] Os gráficos têm unidades, a mesma escala Y quando comparados e uma tabela alternativa (§7)
- [ ] Os filtros estão na barra global e no URL (§8)
- [ ] Ações com um nome e um estilo; erros no formato o quê + porquê + o que fazer (§9)
- [ ] Navegável por teclado, com foco visível (§11)
```

---

## Anexo A — Problemas da 8.1 e regra correspondente

Resultado da avaliação heurística inicial da 8.1 (branch `feature/operator-resource-monitoring`).

| # | Gravidade | Problema | Regra |
|---|---|---|---|
| 1 | 4 | A Overview não mostra Used / Reserved / Available / Capacity | §1, §3.1, §4.2 |
| 2 | 3 | Não há maneira de ver as zonas sobrecarregadas (falta o heatmap; a lista de zonas não mostra utilização) | §6.4, §7 |
| 3 | 3 | Termos internos ("inventory groups", "scope", "control path", "unrequested allocatable") | §3 |
| 4 | 3 | Sobrecarga de informação nas tabelas de nodes e na cobertura | §2.3, §5.2 |
| 5 | 3 | Um workload em falta põe o total inteiro como "Unavailable" | §5.2 |
| 6 | 2 | mCPU / vCPU e unidades misturadas na mesma coluna | §4.1 |
| 7 | 2 | Números alinhados à esquerda | §4.3 |
| 8 | 2 | Não há filtros globais (developer, aplicação, período) | §8 |
| 9 | 2 | Botões de refresh inconsistentes | §9.1 |
| 10 | 2 | Mensagens de erro sem ação de recuperação | §9.4 |
| 11 | 1 | UTC e hora local misturados | §4.4 |
