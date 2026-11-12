// Falas do escritório por personalidade.
//   deliver: o chefe entregando um pedido ao Claude
//   wait:    o chefe quando o Claude precisa dele
//   ack:     um agent recebendo trabalho
//   done:    um agent entregando
//   round:   o chefe passando pela mesa de alguém
export const LINES = {
  normal: {
    deliver: null,
    wait: ["O Claude precisa de mim"],
    ack: ["Deixa comigo", "Bora", "Já vou"],
    done: ["Pronto!", "Feito", "Entregue"],
    round: ["Como está indo?", "Tudo certo aí?"],
  },
  calmo: {
    deliver: ["Sem pressa, pessoal", "Quando der, tá?", "Respira e faz com calma"],
    wait: ["Opa, me chamaram. Já vou", "Tranquilo, tô vendo"],
    ack: ["Com calma, chefe", "Vou com carinho", "Tranquilo"],
    done: ["Prontinho", "Feito com calma", "Tudo em paz"],
    round: ["Lindo trabalho", "Vai no seu tempo", "Quer um chá?"],
  },
  bravo: {
    deliver: ["Pra ontem!", "Quero isso agora!", "Sem desculpa, hein!", "Isso era pra semana passada!"],
    wait: ["Quem me chamou?!", "De novo?!", "Fala logo!"],
    ack: ["Sim, chefe!", "Já tô fazendo!", "Agora mesmo!", "Não grita, por favor"],
    done: ["Pronto, chefe!", "Entregue antes do prazo!", "Pode conferir!"],
    round: ["Tá devagar isso aí!", "Cadê?!", "Anda, anda!", "Hum. Até que tá bom."],
  },
  arrogante: {
    deliver: ["Faz do jeito que eu faria", "Óbvio, né", "Algo simples, até pra vocês", "Eu faria em 5 minutos"],
    wait: ["Precisam do gênio aqui", "Sem mim nada anda"],
    ack: ["Claro, ó grande líder", "Como quiser, mestre", "Ninguém faz como o senhor"],
    done: ["Digno do senhor", "Perfeito, como sempre", "Aprovado pelo gênio?"],
    round: ["Eu faria melhor", "Medíocre. Continue.", "Aprendam comigo"],
  },
  engracado: {
    deliver: ["Bora, que o café tá esfriando", "Nada de bug, só feature", "Funciona na minha máquina"],
    wait: ["Me chamaram? Sou famoso", "Opa, o boss chegou"],
    ack: ["Vou commitar meus sonhos", "Partiu codar", "Segura o deploy"],
    done: ["Bug? Não conheço", "Saiu do forno", "Passou nos testes, juro"],
    round: ["Isso compila?", "Cadê o meu café?", "Tá rodando? Então não mexe"],
  },
  dramatico: {
    deliver: ["O destino da empresa está em suas mãos", "É agora ou nunca!", "Que os deuses do código nos ajudem"],
    wait: ["Me chamaram... que tragédia", "Ó céus, uma permissão!"],
    ack: ["Darei minha vida por isso!", "Por você, tudo", "Que drama..."],
    done: ["Conseguimos! Contra tudo!", "Um final feliz!", "Choro de alegria"],
    round: ["Esse código me emociona", "Que cena!", "Não aguento tanta beleza"],
  },
  motivador: {
    deliver: ["Vocês são incríveis!", "Hoje é dia de vitória!", "Bora fazer história!"],
    wait: ["Bora resolver juntos!", "Tô contigo!"],
    ack: ["Vamos com tudo!", "Foco total!", "É isso!"],
    done: ["Vitória!", "Mais uma conquista!", "Orgulho desse time!"],
    round: ["Tá ficando top!", "Você é fera!", "Continue assim!"],
  },
};

export const line = (persona, kind) => {
  const list = (LINES[persona] ?? LINES.normal)[kind] ?? LINES.normal[kind];
  return list ? list[Math.floor(Math.random() * list.length)] : null;
};
