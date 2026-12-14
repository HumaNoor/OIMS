import "dotenv/config";
import { eq } from "drizzle-orm";
import { getDb, type AppDatabase } from "../src/db/index.js";
import {
  categories,
  customers,
  inventory,
  products,
  roles,
  stockMovements,
  suppliers,
  systemSettings,
  users,
} from "../src/db/schema/index.js";
import { ROLE_NAMES, ROLE_PERMISSIONS_MAP } from "../shared/types/index.js";
import { hashPassword } from "../netlify/functions/utils/crypto.js";
import { createOrder } from "../netlify/functions/services/orderService.js";

export async function seedDatabase(dbInstance?: AppDatabase) {
  const db = dbInstance ?? getDb();

  // 1. Seed Roles
  const roleDefs = [
    {
      name: ROLE_NAMES.ADMIN,
      description: "Full administrative access to all OIMS modules, users, and settings.",
      permissions: ROLE_PERMISSIONS_MAP[ROLE_NAMES.ADMIN],
    },
    {
      name: ROLE_NAMES.INVENTORY_MANAGER,
      description: "Manages products, inventory adjustments, suppliers, orders, and reports.",
      permissions: ROLE_PERMISSIONS_MAP[ROLE_NAMES.INVENTORY_MANAGER],
    },
    {
      name: ROLE_NAMES.STAFF,
      description: "Handles customer operations, order creation, and order viewing.",
      permissions: ROLE_PERMISSIONS_MAP[ROLE_NAMES.STAFF],
    },
  ];

  const roleMap = new Map<string, string>();
  for (const r of roleDefs) {
    const [existing] = await db
      .select()
      .from(roles)
      .where(eq(roles.name, r.name))
      .limit(1);

    if (existing) {
      await db
        .update(roles)
        .set({ permissions: r.permissions, description: r.description })
        .where(eq(roles.id, existing.id));
      roleMap.set(r.name, existing.id);
    } else {
      const [inserted] = await db.insert(roles).values(r).returning();
      roleMap.set(r.name, inserted.id);
    }
  }

  // 2. Seed Users
  const defaultPassword = process.env.SEED_DEFAULT_PASSWORD || "OimsAdmin2026!";
  const seedUsers = [
    {
      fullName: "Elena Vance",
      email: "admin@oims.enterprise",
      roleName: ROLE_NAMES.ADMIN,
    },
    {
      fullName: "Marcus Thorne",
      email: "inventory@oims.enterprise",
      roleName: ROLE_NAMES.INVENTORY_MANAGER,
    },
    {
      fullName: "Sarah Jenkins",
      email: "staff@oims.enterprise",
      roleName: ROLE_NAMES.STAFF,
    },
  ];

  let adminUserId = "";
  for (const u of seedUsers) {
    const [existing] = await db
      .select()
      .from(users)
      .where(eq(users.email, u.email))
      .limit(1);

    if (existing) {
      if (u.roleName === ROLE_NAMES.ADMIN) adminUserId = existing.id;
    } else {
      const passwordHash = await hashPassword(defaultPassword);
      const [inserted] = await db
        .insert(users)
        .values({
          fullName: u.fullName,
          email: u.email,
          passwordHash,
          roleId: roleMap.get(u.roleName)!,
          isActive: true,
        })
        .returning();
      if (u.roleName === ROLE_NAMES.ADMIN) adminUserId = inserted.id;
    }
  }

  // 3. Seed System Settings
  await db
    .insert(systemSettings)
    .values({
      id: 1,
      companyName: "OIMS Enterprise Supply",
      currencyCode: "USD",
      defaultTaxRate: "0.0800",
      defaultLowStockThreshold: 10,
      updatedByUserId: adminUserId,
    })
    .onConflictDoNothing();

  // Check if business data already seeded
  const existingProducts = await db.select({ id: products.id }).from(products).limit(1);
  if (existingProducts.length > 0) {
    return { seeded: false, message: "Business data already present; roles/users verified." };
  }

  // 4. Categories
  const categoryData = [
    { name: "Enterprise Hardware", description: "Servers, workstations, and networking gear" },
    { name: "Peripherals & Displays", description: "Monitors, docks, keyboards, and accessories" },
    { name: "Storage & Memory", description: "NVMe SSDs, enterprise HDDs, and ECC RAM" },
    { name: "Cabling & Power", description: "UPS units, PDUs, fiber and Ethernet cabling" },
  ];
  const insertedCategories = await db.insert(categories).values(categoryData).returning();
  const catByName = new Map(insertedCategories.map((c) => [c.name, c.id]));

  // 5. Suppliers
  const supplierData = [
    {
      name: "Apex MicroSystems Corp",
      email: "orders@apexmicro.example.com",
      phone: "+1-408-555-0142",
      address: "2150 Silicon Valley Blvd, San Jose, CA 95131",
    },
    {
      name: "Nordic Display & Optics",
      email: "supply@nordicoptics.example.com",
      phone: "+1-206-555-0198",
      address: "840 Harbor View Way, Seattle, WA 98101",
    },
    {
      name: "Vanguard Power & Infra",
      email: "fulfillment@vanguardinfra.example.com",
      phone: "+1-512-555-0175",
      address: "4900 Commerce Park Dr, Austin, TX 78758",
    },
  ];
  const insertedSuppliers = await db.insert(suppliers).values(supplierData).returning();
  const supByName = new Map(insertedSuppliers.map((s) => [s.name, s.id]));

  // 6. Products + Inventory + Stock Movements
  const productSeeds = [
    {
      name: "RackMount Edge Server R420",
      sku: "SRV-R420-ENT",
      category: "Enterprise Hardware",
      supplier: "Apex MicroSystems Corp",
      unitPrice: "2499.00",
      qty: 18,
      min: 5,
      description: "2U dual-socket edge compute server with redundant PSU",
    },
    {
      name: "Managed 48-Port PoE+ Switch",
      sku: "NET-SW48-POE",
      category: "Enterprise Hardware",
      supplier: "Apex MicroSystems Corp",
      unitPrice: "849.00",
      qty: 6,
      min: 8,
      description: "Layer-3 managed Gigabit switch with 4x 10G SFP+ uplinks",
    },
    {
      name: "UltraSharp 32 4K USB-C Hub Monitor",
      sku: "DSP-32-4KUSB",
      category: "Peripherals & Displays",
      supplier: "Nordic Display & Optics",
      unitPrice: "679.00",
      qty: 34,
      min: 10,
      description: "31.5-inch IPS Black 4K display with 90W power delivery",
    },
    {
      name: "Thunderbolt 4 Enterprise Dock",
      sku: "ACC-TB4-DOCK",
      category: "Peripherals & Displays",
      supplier: "Nordic Display & Optics",
      unitPrice: "289.00",
      qty: 4,
      min: 10,
      description: "Dual-4K Thunderbolt 4 dock with 2.5GbE and 130W charging",
    },
    {
      name: "NVMe PCIe 4.0 Enterprise SSD 4TB",
      sku: "STR-NVME-4TB",
      category: "Storage & Memory",
      supplier: "Apex MicroSystems Corp",
      unitPrice: "429.00",
      qty: 42,
      min: 12,
      description: "High-endurance U.3/M.2 enterprise solid state drive",
    },
    {
      name: "DDR5 ECC Registered 64GB Kit",
      sku: "MEM-DDR5-64G",
      category: "Storage & Memory",
      supplier: "Apex MicroSystems Corp",
      unitPrice: "319.00",
      qty: 9,
      min: 10,
      description: "4800MT/s RDIMM server memory module kit",
    },
    {
      name: "Smart-UPS 1500VA Rackmount",
      sku: "PWR-UPS-1500",
      category: "Cabling & Power",
      supplier: "Vanguard Power & Infra",
      unitPrice: "599.00",
      qty: 14,
      min: 6,
      description: "Pure sine wave rackmount battery backup with network card",
    },
    {
      name: "Cat6A Shielded Patch Bundle (25-Pack)",
      sku: "CBL-C6A-25PK",
      category: "Cabling & Power",
      supplier: "Vanguard Power & Infra",
      unitPrice: "115.00",
      qty: 65,
      min: 15,
      description: "10GbE certified slim shielded patch cables, 6ft",
    },
  ];

  const productIdsBySku = new Map<string, string>();
  for (const p of productSeeds) {
    const [prod] = await db
      .insert(products)
      .values({
        name: p.name,
        sku: p.sku,
        categoryId: catByName.get(p.category)!,
        supplierId: supByName.get(p.supplier)!,
        unitPrice: p.unitPrice,
        description: p.description,
      })
      .returning();

    productIdsBySku.set(p.sku, prod.id);

    await db.insert(inventory).values({
      productId: prod.id,
      quantityAvailable: p.qty,
      minimumStockLevel: p.min,
    });

    await db.insert(stockMovements).values({
      productId: prod.id,
      movementType: "INITIAL",
      quantity: p.qty,
      previousQuantity: 0,
      newQuantity: p.qty,
      reason: "Initial catalog stock provisioning",
      userId: adminUserId,
    });
  }

  // 7. Customers
  const customerSeeds = [
    {
      fullName: "Meridian Logistics Group",
      email: "procurement@meridianlogistics.example.com",
      phone: "+1-312-555-0114",
      address: "300 N LaSalle Dr, Chicago, IL 60654",
    },
    {
      fullName: "Cobalt Health Systems",
      email: "it-purchasing@cobalthealth.example.com",
      phone: "+1-617-555-0183",
      address: "125 High St, Boston, MA 02110",
    },
    {
      fullName: "Summit FinTech Labs",
      email: "ops@summitfintech.example.com",
      phone: "+1-212-555-0166",
      address: "100 Hudson St, New York, NY 10013",
    },
  ];
  const insertedCustomers = await db.insert(customers).values(customerSeeds).returning();

  // 8. Create real transactional orders so stock deductions & history match
  await createOrder(
    {
      customerId: insertedCustomers[0].id,
      items: [
        { productId: productIdsBySku.get("SRV-R420-ENT")!, quantity: 2 },
        { productId: productIdsBySku.get("PWR-UPS-1500")!, quantity: 2 },
      ],
      discountAmount: 150,
      taxRate: 0.08,
      notes: "Q4 regional hub deployment",
      idempotencyKey: "seed-order-001",
    },
    adminUserId
  );

  await createOrder(
    {
      customerId: insertedCustomers[1].id,
      items: [
        { productId: productIdsBySku.get("DSP-32-4KUSB")!, quantity: 5 },
        { productId: productIdsBySku.get("CBL-C6A-25PK")!, quantity: 4 },
      ],
      discountAmount: 0,
      taxRate: 0.08,
      notes: "Clinical workstation refresh",
      idempotencyKey: "seed-order-002",
    },
    adminUserId
  );

  return { seeded: true, message: "Database seeded with operational catalog, users, and orders." };
}

if (import.meta.url === `file://${process.argv[1]}` || process.argv[1]?.endsWith("seed.ts")) {
  seedDatabase()
    .then((res) => {
      console.log(res.message);
      process.exit(0);
    })
    .catch((err) => {
      console.error("Seed failed:", err);
      process.exit(1);
    });
}
