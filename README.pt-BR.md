# G-LLM Client

[简体中文](./README.md) | [繁體中文](./README.zh-TW.md) | [English](./README.en-US.md) | [日本語](./README.ja-JP.md) | [한국어](./README.ko-KR.md) | [Español](./README.es-ES.md) | [Português (Brasil)](./README.pt-BR.md) | [Deutsch](./README.de-DE.md) | [Français](./README.fr-FR.md) | [Русский](./README.ru-RU.md) | [العربية](./README.ar.md) | [हिन्दी](./README.hi-IN.md) | [Bahasa Indonesia](./README.id-ID.md)

Versão atual do código: [V2.0.47](docs/releases/v2.0.47.md)

> Uma bancada de trabalho de IA para desktop multiplataforma desenvolvida de forma própria: use seus próprios modelos e chaves de API e resolva conversas, compreensão de arquivos, referências de conhecimento, perguntas com capturas de tela e tarefas de espaço de trabalho em um cliente local-first.

[Baixar o cliente](https://llm.gprophet.com/download) · [Microsoft Store](https://apps.microsoft.com/detail/9MVD547V4ZN9) · [Mac App Store](https://apps.apple.com/app/id6830715482) · [GitHub Releases](https://github.com/filwu8/G-LLM-Client/releases)

## Por que usá-lo

- **Consistente nas três plataformas, totalmente próprio**: experiência unificada em Windows / macOS / Linux, com bandeja e chat rápido flutuante no Windows; as builds de macOS são assinadas com Developer ID e notarizadas pela Apple, sem depender de clientes de terceiros reaproveitados.
- **Seus modelos e seus dados sob seu controle**: você traz sua própria chave de API; há suporte ao gateway G-LLM, provedores compatíveis com OpenAI e protocolos nativos Anthropic / Gemini. Conversas, assistentes, bases de conhecimento e memória ficam primeiro na sua máquina — nada de chats, chaves de API, arquivos, capturas de tela ou conteúdo de bases de conhecimento é coletado.
- **Assistente primeiro, além do chat**: crie ou escolha assistentes por cenário; o assistente orquestrador "Weiwo" divide tarefas complexas entre vários assistentes especializados trabalhando em paralelo.
- **Um agente de espaço de trabalho que executa**: lê e modifica arquivos, roda scripts e assume o controle de um navegador supervisionado nos diretórios autorizados; o Windows oferece sandbox de escrita com isolamento a nível de sistema operacional, cada ação é aprovada individualmente e as regras de permissão memorizadas podem ser consultadas e revogadas.

## Para quem é / para quem não é

- **É para**: pessoas e equipes que querem trazer os próprios modelos, valorizam dados locais e privacidade e precisam de uma experiência de desktop unificada nas três plataformas; e empresas que precisam de marca branca, OEM ou implantação privativa (veja a [licença comercial](./COMMERCIAL_LICENSE.md)).
- **Não é para**: quem espera configuração zero e um serviço de chat hospedado de um único fornecedor — este projeto exige que você forneça seu próprio provedor de modelos e chave de API.

## Licença e versões

Desde a V1.1.0 o projeto usa [BUSL-1.1](./LICENSE): uso pessoal e uso empresarial interno são gratuitos; marca branca, OEM, revenda, distribuição por concorrentes e oferecer serviços hospedados ou de gestão a terceiros exigem [licença comercial](./COMMERCIAL_LICENSE.md). A data de conversão de cada versão segue o `LICENSE` que a acompanha. A versão pública atual na Microsoft Store é a V2.0.46 (a V2.0.47 está em certificação), conforme a [página da Store](https://apps.microsoft.com/detail/9MVD547V4ZN9).

## Principais recursos

- Assistentes por função com modelos, Skills, ferramentas e assistentes colaboradores configuráveis.
- Leitura, edição e criação de arquivos em pastas autorizadas, com o progresso das operações visível.
- Modo de objetivo autônomo para planejar etapas, usar ferramentas, trabalhar continuamente e verificar entregas.
- Compatibilidade com APIs OpenAI-compatible na nuvem, no computador local e na rede LAN.
- Pesquisa na web, modelos de geração de imagens, base de conhecimento, conversa rápida e estatísticas locais.
- Conversas, configurações e dados de trabalho ficam armazenados localmente por padrão.

## Instalação

Baixe a versão para o seu sistema na [página de download](https://llm.gprophet.com/download) ou no [GitHub Releases](https://github.com/filwu8/G-LLM-Client/releases).

## Documentação e licença

Consulte o [README em chinês](./README.md) ou o [README em inglês](./README.en-US.md) para obter a documentação completa e atualizada. A partir da V1.1.0, aplica-se a BUSL-1.1; a data de conversão é definida no `LICENSE` de cada versão. A V1.0.10 e versões anteriores permanecem sob AGPL-3.0-only conforme suas tags.
