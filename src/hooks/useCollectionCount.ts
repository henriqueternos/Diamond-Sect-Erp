import { useEffect, useState } from "react";
import { collection, getCountFromServer } from "firebase/firestore";
import { db } from "../firebase/firebaseConfig";

/** Quantos documentos a coleção tem, sem baixá-los (1 leitura a cada 1.000). */
export function useCollectionCount(name: string): number | null {
  const [count, setCount] = useState<number | null>(null);
  useEffect(() => {
    let alive = true;
    getCountFromServer(collection(db, name))
      .then((snap) => alive && setCount(snap.data().count))
      .catch((error) => {
        if (import.meta.env.DEV) console.error(`Contagem de "${name}" falhou:`, error);
      });
    return () => {
      alive = false;
    };
  }, [name]);
  return count;
}
