import { createUserWithEmailAndPassword, signOut } from "firebase/auth";
import { collection, doc, getDoc, getDocs, onSnapshot, orderBy, query, serverTimestamp, setDoc, updateDoc } from "firebase/firestore";
import { db } from "../firebase/firebaseConfig";
import { getSecondaryAuth } from "../firebase/secondaryAuth";
import { AppUser, ModuleKey, PermissionAction, Permissions, UserRole } from "../types";
import { LogService } from "./LogService";
import { AuthService, loginLookupKey } from "./AuthService";

const usersCol = collection(db, "users");

export const ALL_MODULES: ModuleKey[] = [
  "dashboard",
  "clients",
  "orders",
  "products",
  "financial",
  "reports",
  "contracts",
  "withdrawal",
  "settings",
  "cashFlow",
  "expenses",
  "calendar",
  "invoices",
];

export const ALL_ACTIONS: PermissionAction[] = ["view", "create", "edit", "delete", "print", "downloadPdf", "sendEmail"];

export function emptyPermissions(): Permissions {
  const perms = {} as Permissions;
  ALL_MODULES.forEach((m) => {
    perms[m] = {};
  });
  return perms;
}

/** Permissões padrão sugeridas para um vendedor: opera o dia a dia, mas não
 * mexe em configurações nem exclui pedidos. */
export function defaultSellerPermissions(): Permissions {
  const perms = emptyPermissions();
  (["dashboard", "clients", "orders", "products", "calendar"] as ModuleKey[]).forEach((m) => {
    perms[m] = { view: true, create: true, edit: true, print: true, downloadPdf: true, sendEmail: true };
  });
  perms.financial = { view: true };
  perms.reports = { view: true };
  perms.invoices = { view: true, edit: true };
  return perms;
}

export const EmployeeService = {
  subscribeAll(callback: (users: AppUser[]) => void) {
    const q = query(usersCol, orderBy("name", "asc"));
    return onSnapshot(q, (snap) => {
      callback(snap.docs.map((d) => ({ id: d.id, ...(d.data() as any) })) as AppUser[]);
    });
  },

  /** Cria a conta no Authentication (via app secundário) e o perfil no Firestore. */
  async create(
    data: { loginUsername: string; email: string; password: string; name: string; role: UserRole; permissions: Permissions },
    admin: { id: string; name: string }
  ) {
    const login = data.loginUsername.trim();
    if (!login) throw new Error("Informe o login do funcionário.");
    if (await AuthService.findEmailByUsername(login)) {
      throw new Error("Já existe um usuário com esse login. Escolha outro.");
    }
    const secondaryAuth = getSecondaryAuth();
    const credential = await createUserWithEmailAndPassword(secondaryAuth, data.email, data.password);
    const uid = credential.user.uid;
    await signOut(secondaryAuth); // não deixa a sessão secundária pendurada

    await setDoc(doc(db, "users", uid), {
      loginUsername: login,
      email: data.email,
      name: data.name,
      role: data.role,
      active: true,
      permissions: data.permissions,
      createdAt: serverTimestamp(),
    });

    // Índice usado só para o login achar o e-mail pelo nome de usuário.
    await setDoc(doc(db, "loginLookup", loginLookupKey(login)), { uid, email: data.email });

    await LogService.record({
      userId: admin.id,
      userName: admin.name,
      action: "funcionario_criado",
      module: "settings",
      recordId: uid,
      details: `Funcionário ${data.name} (${data.loginUsername}) criado`,
    });

    return uid;
  },

  /**
   * Garante que cada funcionário já cadastrado tenha o registro em
   * `loginLookup` (necessário porque `users` deixou de ser legível sem login).
   * Só roda para administrador e é seguro repetir: apenas cria o que faltar.
   */
  async syncLoginLookup(): Promise<void> {
    const snap = await getDocs(collection(db, "users"));
    for (const d of snap.docs) {
      const u = d.data() as { loginUsername?: string; email?: string };
      if (!u.loginUsername || !u.email) continue;
      const ref = doc(db, "loginLookup", loginLookupKey(u.loginUsername));
      if ((await getDoc(ref)).exists()) continue;
      await setDoc(ref, { uid: d.id, email: u.email });
    }
  },

  async updatePermissions(uid: string, permissions: Permissions, admin: { id: string; name: string }) {
    await updateDoc(doc(db, "users", uid), { permissions });
    await LogService.record({
      userId: admin.id,
      userName: admin.name,
      action: "permissoes_alteradas",
      module: "settings",
      recordId: uid,
    });
  },

  async setActive(uid: string, active: boolean, admin: { id: string; name: string }) {
    await updateDoc(doc(db, "users", uid), { active });
    await LogService.record({
      userId: admin.id,
      userName: admin.name,
      action: active ? "funcionario_ativado" : "funcionario_desativado",
      module: "settings",
      recordId: uid,
    });
  },

  async updateBasicInfo(uid: string, data: { name: string; role: UserRole }) {
    await updateDoc(doc(db, "users", uid), data);
  },
};
