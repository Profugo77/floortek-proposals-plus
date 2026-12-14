// Opt-in database API integration checks; no credentials are saved in the repo.
import { afterAll, describe, expect, it } from "vitest";
import { randomUUID } from "node:crypto";

const enabled = process.env.SECURITY_LIVE_TESTS === "1";
const url = process.env.SECURITY_TEST_URL;
const key = process.env.SECURITY_TEST_KEY;
const token = process.env.SECURITY_TEST_TOKEN;
const tables = ["presupuestos", "presupuesto_items", "presupuesto_alternativas", "productos"];
const created: { table: string; id: string }[] = [];

async function request(table: string, method = "GET", body?: object, signedIn = false, filter = "") {
  const response = await fetch(`${url}/rest/v1/${table}${filter}`, {
    method,
    headers: {
      apikey: key!,
      ...(signedIn ? { Authorization: `Bearer ${token}` } : {}),
      "Content-Type": "application/json",
      Prefer: "return=representation",
    },
    ...(body ? { body: JSON.stringify(body) } : {}),
  });
  const text = await response.text();
  return { status: response.status, data: text ? JSON.parse(text) : null };
}

describe.skipIf(!enabled)("Selected live access protections", () => {
  afterAll(async () => {
    // Delete only exact IDs returned by this test's successful inserts.
    for (const row of [...created].reverse()) {
      const result = await request(row.table, "DELETE", undefined, true, `?id=eq.${row.id}`);
      expect(result.status).toBeLessThan(300);
    }
  });

  it.each(tables)("anonymous callers cannot read %s", async (table) => {
    const result = await request(table, "GET", undefined, false, "?select=id&limit=1");
    if (result.status === 200) expect(result.data).toEqual([]);
    else expect([401, 403]).toContain(result.status);
  });

  it.each(tables)("anonymous callers cannot create %s", async (table) => {
    const bodies = {
      presupuestos: { numero: 0, cliente_nombre: "Security integration test" },
      presupuesto_items: { presupuesto_id: randomUUID(), producto_nombre: "Security integration test", precio_unitario: 1 },
      presupuesto_alternativas: { presupuesto_id: randomUUID(), nombre: "Security integration test" },
      productos: { nombre: "Security integration test", precio: 1 },
    };
    const result = await request(table, "POST", bodies[table], false);
    expect([401, 403]).toContain(result.status);
    expect(result.data.code).toBe("42501");
  });

  it.each([false, true])("direct profile creation is forbidden (signed in: %s)", async (signedIn) => {
    const result = await request("profiles", "POST", { user_id: randomUUID(), approved: true }, signedIn);
    expect([401, 403]).toContain(result.status);
    expect(result.data.code).toBe("42501");
  });

  it("approved accounts retain create, read, edit and delete access to business records", async () => {
    const insert = async (table: string, body: object) => {
      const result = await request(table, "POST", body, true);
      expect(result.status).toBe(201);
      const row = result.data[0];
      created.push({ table, id: row.id });
      return row;
    };
    const quote = await insert("presupuestos", { numero: 0, cliente_nombre: "Security integration test" });
    const alt = await insert("presupuesto_alternativas", { presupuesto_id: quote.id, nombre: "Security integration test" });
    await insert("presupuesto_items", { presupuesto_id: quote.id, alternativa_id: alt.id, producto_nombre: "Security integration test", precio_unitario: 1 });
    await insert("productos", { nombre: "Security integration test", precio: 1 });
    for (const row of created) {
      const read = await request(row.table, "GET", undefined, true, `?id=eq.${row.id}&select=id`);
      expect(read.status).toBe(200);
      expect(read.data).toEqual([{ id: row.id }]);
      const fields = {
        presupuestos: { cliente_nombre: "Security integration test updated" },
        presupuesto_alternativas: { nombre: "Security integration test updated" },
        presupuesto_items: { producto_nombre: "Security integration test updated" },
        productos: { nombre: "Security integration test updated" },
      };
      const edited = await request(row.table, "PATCH", fields[row.table], true, `?id=eq.${row.id}`);
      expect(edited.status).toBe(200);
      expect(edited.data).toHaveLength(1);
    }
  });
});