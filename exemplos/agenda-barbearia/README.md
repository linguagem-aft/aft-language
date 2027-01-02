# agenda-barbearia

O cliente escolhe o serviço, o barbeiro e um horário livre, e recebe um endereço
por onde pode cancelar. A barbearia vê o dia num painel com senha.

```bash
cd exemplos/agenda-barbearia
aft test tests/                                     # 15 testes, sem abrir porta
PAINEL_SENHA=escolha-uma aft run src/main.aft       # http://127.0.0.1:8080
```

O painel fica em `/painel`, com o usuário `barbearia`. Sem `PAINEL_SENHA`, ele não abre.

## Os arquivos

| Arquivo | O que tem |
|---|---|
| `src/agenda.aft` | As regras: serviços, turnos, choque de horário, prazo. Nenhuma tela |
| `src/app.aft` | As rotas e o que cada tela recebe |
| `src/main.aft` | Lê a porta e sobe |
| `views/`, `www/` | As telas e o desenho, sem JavaScript |

## O que este projeto mostra

**Marcar e conferir na mesma transação.** Ver se está livre e só depois gravar deixa
uma fresta: duas pessoas veem o mesmo horário livre e as duas gravam. Aqui as duas
coisas acontecem dentro de `DB.transacao`, e há um teste com dez pessoas ao mesmo tempo.

**O relógio entra como argumento.** Nenhuma regra pergunta a hora: ela recebe
`{"dia": ..., "minuto": ...}`. Por isso os testes dão o mesmo resultado num domingo.

**Hora é número.** Minutos desde a meia-noite: 9h30 é 570. Dois horários se chocam
quando cada um começa antes de o outro terminar, e isso vira uma linha.

## Pôr no ar

```bash
aft devops docker                # escreve o Dockerfile
AGENDA_BANCO=/dados/agenda.db    # fora do contêiner, para não perder a agenda
```

Na frente, um servidor com HTTPS: a senha do painel vai em todo pedido.

## O que não faz

Não manda mensagem nem cobra. Para lembrar o cliente, ligue o `Arcane.Email` ou o
`Arcane.Telegram` no fim de `marcar`.
