import { database } from "./database";
import { provision, syncProducts } from "./operations";
import { readFileSync } from "node:fs";
async function run() {
  const { BMC_DATABASE_URL: url, BMC_NEW_ADMIN_PASSWORD: password } =
    process.env;
  if (!url?.startsWith("postgresql://")) throw Error();
  const db = database(url);
  try {
    const [action, a, b] = process.argv.slice(2);
    if (action === "create" && password)
      console.log(await provision(db, a, b, password));
    else if (action === "products")
      console.log(
        "Products changed",
        await syncProducts(db, a, JSON.parse(readFileSync(b, "utf8"))),
      );
    else throw Error();
  } finally {
    await db.close();
  }
}
run().catch(() => {
  console.error(
    "Operation failed. Verify connection, inputs and conflicting records.",
  );
  process.exitCode = 1;
});
