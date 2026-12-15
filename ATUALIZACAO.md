# Atualização de segurança e aparência

## O que mudou
- **Login:** o sistema não precisa mais ler a lista de usuários antes do login. Usa um índice `loginLookup` (só leitura pela chave exata). A coleção `users` passa a ser lida só por quem está logado.
- **Regras:** excluir clientes, produtos, despesas e notas fiscais agora é só para gerente/admin.
- **Backup:** a importação só aceita referências para coleções do próprio sistema.
- **Aparência (Configurações > Aparência):** nome, logo, cor de destaque e tema padrão (claro/escuro/automático). Fica salvo em `companySettings/appearance` (coleção que já existia; só admin grava).
- **Dashboard:** atalhos rápidos; clicar em "Valor recebido" lista os pagamentos e em "Valor em aberto" lista os pedidos (com botão para abrir); "Base cadastrada" abre os clientes e agora só conta os documentos, sem baixar todos. Selo de ajuste das peças nas Provas e Retiradas. A aprovação em lote "Tudo OK" foi **mantida**.
- **Design:** nova paleta (azul-índigo), menu lateral escuro com brilho na cor de destaque, cabeçalhos de página, campos e tabelas redesenhados, tela de login com apresentação, tela de pedido com etapas no topo e total sempre visível.
- Nada mudou em `firebaseConfig` (valores), Cloudinary, domínio ou nas coleções existentes.

## ORDEM CERTA para publicar (importante)
Se publicar as regras finais antes do passo 3, ninguém consegue entrar.

1. No Console do Firebase > Firestore > Regras, cole o conteúdo de **`firestore.rules.passo1-transicao`** e publique.
2. Publique o código novo (push no GitHub, como você já faz).
3. Entre **uma vez como administrador**. Isso cria o índice de login de todos os funcionários automaticamente.
4. Confirme que um funcionário consegue entrar (teste com uma conta de vendedor).
5. Cole o conteúdo de **`firestore.rules`** (versão final) no Console e publique.

## Atenção
- Com a regra final, um vendedor que tinha permissão de "excluir" cliente/produto na matriz de permissões não conseguirá mais excluir (só gerente/admin).
- O bloqueio de 5 tentativas de login fica só no navegador. Sem servidor próprio isso não dá para tornar totalmente seguro; o Firebase também limita tentativas por conta própria.
