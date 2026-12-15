import { initializeApp } from "firebase/app";
import { getAuth } from "firebase/auth";
import { initializeFirestore } from "firebase/firestore";

// Configuração do projeto Diamond Sect
// A apiKey do Firebase para web é pública por natureza (ela só identifica o
// projeto). Quem protege os dados são as regras do Firestore (firestore.rules).
// Recomendado: no Google Cloud Console > APIs e serviços > Credenciais, restrinja
// esta chave ao domínio do sistema (restrição por "referenciador HTTP").
const firebaseConfig = {
  apiKey: "AIzaSyBk6jVkDMJ8-Nq1HZS5q-JeaF6w_NQzJ1I",
  authDomain: "diamond-sect-sistem.firebaseapp.com",
  projectId: "diamond-sect-sistem",
  storageBucket: "diamond-sect-sistem.firebasestorage.app",
  messagingSenderId: "458480084114",
  appId: "1:458480084114:web:a167e2dc8953ae235cb24b",
};

export const app = initializeApp(firebaseConfig);

// Autenticação (E-mail/Senha)
export const auth = getAuth(app);

// Cloud Firestore — banco de dados principal do sistema
// ignoreUndefinedProperties: campos opcionais "undefined" são simplesmente
// omitidos na gravação, em vez de o Firestore recusar o documento inteiro.
export const db = initializeFirestore(app, { ignoreUndefinedProperties: true });

// OBS: Cloud Storage não é utilizado neste projeto (plano Spark / 100% gratuito).
// Campos de imagem (produtos, clientes) devem ser tratados como URL de texto opcional.
