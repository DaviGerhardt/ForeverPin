# ForeverPin

Seu feed do Pinterest — com a sua conta e as recomendações do algoritmo — dentro do Premiere Pro.
Arraste imagens e vídeos direto para a timeline, ou insira na agulha com o botão direito.

by revmpt · uso pessoal

## Instalar
1. Baixe o `ForeverPin-Setup-vX.exe` em [Releases](https://github.com/DaviGerhardt/ForeverPin/releases/latest) e dê dois cliques.
   Se o Windows mostrar "O Windows protegeu o computador", clique em **Mais informações › Executar assim mesmo**.
2. No Premiere: **Janela › Extensões › ForeverPin**. Se ele não aparecer, feche e abra o Premiere.

Já tem o ForeverPin? Rode o instalador por cima: login, histórico e ajustes ficam.
O `ForeverPin-vX.zip` é o pacote que o próprio painel usa para se atualizar.

Sem Creative Cloud, sem loja: o instalador só copia a pasta para
`%APPDATA%\Adobe\CEP\extensions\ForeverPin` e libera extensões não assinadas (`PlayerDebugMode`).

## Atualizações
O painel confere os Releases deste repositório ao abrir (e a cada 6 h). Se houver versão nova,
aparece um aviso no topo; um clique baixa, confere o SHA-256, guarda backup da versão atual e troca os arquivos.

## Como funciona
| Parte | Arquivo |
|---|---|
| Painel (CEP, HTML/JS, Node) | `extension/index.html`, `extension/js/*` |
| Login: abre o Opera GX/Edge/Chrome num perfil separado e lê a sessão pela porta de depuração | `extension/js/login.js` |
| Feed, busca, pastas e Pins (os mesmos pedidos do site — não é API oficial) | `extension/js/pinterest.js` |
| Download e arrastar/inserir | `extension/js/media.js` |
| Importar e colocar na timeline (ExtendScript) | `extension/jsx/host.jsx` |
| Atualização automática | `extension/js/updater.js` |

Dados locais ficam em `%APPDATA%\ForeverPin` (configurações, sessão, perfil do navegador). O que é baixado ao passar o mouse vai para um cache em `%LOCALAPPDATA%\ForeverPin\cache`, que se limpa sozinho (até 300 MB); só o que você usa (dois cliques ou arrastar) vai para `Documentos\ForeverPin`.

## Publicar uma versão
Aumente a versão em `extension/CSXS/manifest.xml` (os dois `Version`) e em `latest.json` (com as novidades) e faça push na `main`.
A Action monta o instalador e o `.zip`, testa no Windows (instalar, atualizar, desinstalar) e cria o Release.
Em ramos `claude/**` ela só testa. As imagens do instalador saem de `node release/arte.js`.

## Depurar
Com o painel aberto no Premiere, abra `http://localhost:8095` no navegador para ver o console.
