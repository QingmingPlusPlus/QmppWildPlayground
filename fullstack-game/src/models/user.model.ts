import { db } from "@/lib/db";

export type User = {
  id: number;
  name: string;
  password: string;
};

export function findUserByName(name: string) {
  return db
    .prepare("select id, name, password from users where name = ?")
    .get(name) as User | undefined;
}
