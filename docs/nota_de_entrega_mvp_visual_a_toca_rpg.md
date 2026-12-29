# Nota de Entrega — MVP de Validação Visual (Painel da Liderança · A Toca RPG)

**De:** Mestre Sumi (Dev / Liderança Técnica)  
**Para:** Mestra Sawa (Gestão / Liderança)  
**Objetivo:** Alinhar o escopo desta primeira entrega (**MVP visual**) para aprovação de identidade, usabilidade e fluxo antes do desenvolvimento da versão final.

---

## 1. Qual é o objetivo deste MVP inicial?

Este primeiro protótipo foi criado especificamente para **validação visual e de experiência de uso**. A ideia é que você possa navegar pelas telas, testar o fluxo dos 3 módulos e pedir ajustes de layout, textos ou organização **antes** de estruturarmos o aplicativo real com banco de dados, login e link externo.

> **Importante:** Nesta etapa, todos os dados são **fictícios/mockados** e ficam salvos apenas no navegador (`localStorage`). Nada vai para um servidor externo ainda.

---

## 2. O que já dá para validar agora?

### Identidade Visual
* Paleta oficial da casa aplicada: **Preto Nanquim (`#141210`)**, **Marrom Taverna (`#4A2B18`)**, **Pergaminho Antigo (`#EDE0D1`)**, **Dourado Fogueira (`#D99B26`)**, **Vermelho Urucum (`#8C2318`)** e **Terracota (`#9E532B`)**.
* Hierarquia tipográfica com `Cinzel` para títulos de seção e `Inter` para textos e formulários. *(A fonte própria `TocaRpg-Regular` e a logo oficial final serão embutidas diretamente na versão real).*

### Os 3 Módulos Navegáveis
1. **Módulo A — Formulário DISC + Radar de Aptidões:** teste o preenchimento dos 16 cenários (`+` e `-`) e das 8 notas do Radar. Veja se a leitura está confortável para o `Batedor · Trainee` e se a visualização do resultado faz sentido (na versão final, essa tela será um link público sem gabarito visível).
2. **Módulo B — Pasta / Fichas da Equipe (Trilha de 90 Dias):** confira o cabeçalho do integrante e as 3 abas (*Perfil Comportamental*, *Checkpoints 30/60/90* com cálculo automático de média/compliance e *Alocação Final em "T"*).
3. **Módulo C — Checklist Semanal & Calendário:** teste a grade de Segunda a Domingo criando, concluindo, editando e excluindo tarefas (incluindo recorrência semanal).

---

## 3. O que fica propositalmente para a próxima fase (App Real)?

Após a sua aprovação visual e os ajustes necessários, levaremos o projeto aprovado para o ambiente de desenvolvimento definitivo (**Antigravity**) para implementar:
* **Fonte e logo oficiais integradas:** arquivo `TocaRpg-Regular.ttf` e `A_Toca_RPG_logo.jpg` carregados localmente no app.
* **Rota pública separada para o DISC:** link externo limpo para os candidatos preencherem sem acesso à área administrativa.
* **Persistência em banco de dados real:** salvamento automático das respostas do Módulo A direto nas fichas do Módulo B (sem depender do navegador).
* **Proteção da Liderança:** login simples restringindo o acesso aos Módulos B e C.

---

## 4. Como me devolver o feedback?

Ao testar o protótipo, basta me apontar de forma direta:
1. **Visual e clima:** cores, contraste, tamanho de fonte e sensação geral da interface.
2. **Fluxo das telas:** se falta algum campo, se algum bloco está poluído ou se prefere mudar a ordem de alguma informação.
3. **Regras de uso:** se os critérios dos checkpoints e as categorias do checklist atendem exatamente à sua rotina semanal.

Assim que fecharmos essa rodada de ajustes, já parto para a construção do aplicativo real.