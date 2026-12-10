import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import { GoogleGenAI } from "@google/genai";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { z } from "zod";
import { DEFAULT_MAP_CENTER } from "../lib/config";

const EMBEDDING_DIMS = 768;
const EMBED_DELAY_MS = 350;

function loadLocalEnv(): void {
  const envPath = path.resolve(process.cwd(), ".env.local");
  if (!fs.existsSync(envPath)) return;
  if (typeof process.loadEnvFile === "function") {
    process.loadEnvFile(envPath);
  }
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

const seedEnvSchema = z.object({
  NEXT_PUBLIC_SUPABASE_URL: z.string().trim().url(),
  SUPABASE_SERVICE_ROLE_KEY: z.string().trim().min(1),
  GEMINI_API_KEY: z.string().trim().min(1),
  GEMINI_EMBEDDING_MODEL: z.string().trim().min(1),
  DEMO_PASSWORD: z.string().trim().min(8),
});

interface DemoItemSeed {
  id: string;
  type: "lost" | "found";
  ownerKey: "owner" | "finder" | "admin";
  category: string;
  description: string;
  attributes: {
    brand: string | null;
    color: string | null;
    material: string | null;
    condition: string | null;
    distinguishing_marks: string[];
    public_summary: string;
  };
  is_sensitive: boolean;
  latOffset: number;
  lngOffset: number;
  location_note: string;
  hoursAgo: number;
  status: "reported" | "matched" | "returned" | "escalated";
  escalation_reason?: string;
}

const DEMO_ITEMS: DemoItemSeed[] = [
  // Returned pair 1 (blue steel bottle)
  {
    id: "90000001-0000-4000-8000-000000000001",
    type: "lost",
    ownerKey: "owner",
    category: "water_bottle",
    description: "Insulated navy blue steel water bottle left near the library reading tables.",
    attributes: {
      brand: "Milton",
      color: "Navy blue",
      material: "Stainless steel",
      condition: "Good",
      distinguishing_marks: ["Matte finish"],
      public_summary: "Navy blue stainless steel Milton water bottle.",
    },
    is_sensitive: false,
    latOffset: 0.0005,
    lngOffset: 0.0004,
    location_note: "Library 2nd floor",
    hoursAgo: 72,
    status: "returned",
  },
  {
    id: "90000001-0000-4000-8000-000000000002",
    type: "found",
    ownerKey: "finder",
    category: "water_bottle",
    description: "Blue insulated steel bottle found on a study desk in the library.",
    attributes: {
      brand: "Milton",
      color: "Navy blue",
      material: "Stainless steel",
      condition: "Good",
      distinguishing_marks: ["Matte finish"],
      public_summary: "Blue insulated stainless steel Milton bottle found in library.",
    },
    is_sensitive: false,
    latOffset: 0.0006,
    lngOffset: 0.0004,
    location_note: "Left at a pickup point (Library Counter)",
    hoursAgo: 70,
    status: "returned",
  },
  // Returned pair 2 (scientific calculator)
  {
    id: "90000001-0000-4000-8000-000000000003",
    type: "lost",
    ownerKey: "owner",
    category: "calculator",
    description: "Grey Casio fx-991EX scientific calculator left after morning exam.",
    attributes: {
      brand: "Casio",
      color: "Grey",
      material: "Plastic",
      condition: "Good",
      distinguishing_marks: ["Slide-on cover"],
      public_summary: "Grey Casio scientific calculator with slide-on cover.",
    },
    is_sensitive: false,
    latOffset: -0.0004,
    lngOffset: -0.0003,
    location_note: "Main lecture block room 204",
    hoursAgo: 54,
    status: "returned",
  },
  {
    id: "90000001-0000-4000-8000-000000000004",
    type: "found",
    ownerKey: "finder",
    category: "calculator",
    description: "Casio scientific calculator found on desk in lecture hall.",
    attributes: {
      brand: "Casio",
      color: "Grey",
      material: "Plastic",
      condition: "Good",
      distinguishing_marks: ["Slide-on cover"],
      public_summary: "Grey Casio fx-991EX calculator found in lecture hall.",
    },
    is_sensitive: false,
    latOffset: -0.0004,
    lngOffset: -0.0002,
    location_note: "Left at a pickup point (Admin Office)",
    hoursAgo: 50,
    status: "returned",
  },
  // Matched pair 1 (canvas backpack)
  {
    id: "90000001-0000-4000-8000-000000000005",
    type: "lost",
    ownerKey: "owner",
    category: "backpack",
    description: "Olive green canvas backpack with leather straps near Student Center.",
    attributes: {
      brand: "Wildcraft",
      color: "Olive green",
      material: "Canvas",
      condition: "Good",
      distinguishing_marks: ["Side mesh pocket"],
      public_summary: "Olive green Wildcraft canvas backpack.",
    },
    is_sensitive: false,
    latOffset: 0.0002,
    lngOffset: 0.0009,
    location_note: "Student Center cafeteria seating",
    hoursAgo: 30,
    status: "matched",
  },
  {
    id: "90000001-0000-4000-8000-000000000006",
    type: "found",
    ownerKey: "finder",
    category: "backpack",
    description: "Green Wildcraft canvas bag found near the Student Center lobby.",
    attributes: {
      brand: "Wildcraft",
      color: "Olive green",
      material: "Canvas",
      condition: "Good",
      distinguishing_marks: ["Side mesh pocket"],
      public_summary: "Olive green Wildcraft canvas bag found at Student Center.",
    },
    is_sensitive: false,
    latOffset: 0.0002,
    lngOffset: 0.001,
    location_note: "With me",
    hoursAgo: 28,
    status: "matched",
  },
  // Matched pair 2 (wireless headphones)
  {
    id: "90000001-0000-4000-8000-000000000007",
    type: "lost",
    ownerKey: "owner",
    category: "headphones",
    description: "White over-ear Sony headphones left on bench near central plaza.",
    attributes: {
      brand: "Sony",
      color: "White",
      material: "Plastic",
      condition: "Good",
      distinguishing_marks: ["Padded headband"],
      public_summary: "White Sony over-ear wireless headphones.",
    },
    is_sensitive: false,
    latOffset: 0.0,
    lngOffset: 0.0,
    location_note: "Central plaza bench",
    hoursAgo: 20,
    status: "matched",
  },
  {
    id: "90000001-0000-4000-8000-000000000008",
    type: "found",
    ownerKey: "finder",
    category: "headphones",
    description: "White Sony wireless headphones picked up from central plaza.",
    attributes: {
      brand: "Sony",
      color: "White",
      material: "Plastic",
      condition: "Good",
      distinguishing_marks: ["Padded headband"],
      public_summary: "White Sony over-ear headphones found near Security Desk.",
    },
    is_sensitive: false,
    latOffset: 0.0001,
    lngOffset: -0.0001,
    location_note: "Left at a pickup point (Security Desk)",
    hoursAgo: 18,
    status: "matched",
  },
  // Escalated sensitive items (no images)
  {
    id: "90000001-0000-4000-8000-000000000009",
    type: "found",
    ownerKey: "finder",
    category: "id_card",
    description: "University student ID badge found near the Main Gate.",
    attributes: {
      brand: null,
      color: "White",
      material: "PVC",
      condition: "Good",
      distinguishing_marks: ["Blue lanyard"],
      public_summary: "University ID card on a blue lanyard.",
    },
    is_sensitive: true,
    latOffset: -0.0009,
    lngOffset: -0.0009,
    location_note: "Left at a pickup point (Main Gate)",
    hoursAgo: 16,
    status: "escalated",
    escalation_reason: "Sensitive item routed to ID desk",
  },
  {
    id: "90000001-0000-4000-8000-000000000010",
    type: "found",
    ownerKey: "finder",
    category: "bank_card",
    description: "Debit card found next to campus ATM kiosk.",
    attributes: {
      brand: null,
      color: "Silver",
      material: "Plastic",
      condition: "Good",
      distinguishing_marks: ["Contactless chip"],
      public_summary: "Silver bank debit card found near ATM kiosk.",
    },
    is_sensitive: true,
    latOffset: -0.0009,
    lngOffset: -0.0008,
    location_note: "Left at a pickup point (Security Desk)",
    hoursAgo: 12,
    status: "escalated",
    escalation_reason: "Sensitive item routed to ID desk",
  },
  // Open reported items (diverse categories & hotspot clusters — NO black phone!)
  {
    id: "90000001-0000-4000-8000-000000000011",
    type: "lost",
    ownerKey: "owner",
    category: "notebook",
    description: "Red spiral-bound lab notebook with physics formulas.",
    attributes: {
      brand: "Classmate",
      color: "Red",
      material: "Paper",
      condition: "Worn",
      distinguishing_marks: ["Spiral binding"],
      public_summary: "Red Classmate spiral-bound lab notebook.",
    },
    is_sensitive: false,
    latOffset: 0.0005,
    lngOffset: 0.0004,
    location_note: "Library ground floor",
    hoursAgo: 44,
    status: "reported",
  },
  {
    id: "90000001-0000-4000-8000-000000000012",
    type: "found",
    ownerKey: "finder",
    category: "keys",
    description: "Set of three brass keys on a metallic carabiner.",
    attributes: {
      brand: null,
      color: "Silver",
      material: "Metal",
      condition: "Good",
      distinguishing_marks: ["Metallic carabiner"],
      public_summary: "Keychain with three brass keys and metal carabiner.",
    },
    is_sensitive: false,
    latOffset: 0.0002,
    lngOffset: 0.0009,
    location_note: "With me",
    hoursAgo: 40,
    status: "reported",
  },
  {
    id: "90000001-0000-4000-8000-000000000013",
    type: "lost",
    ownerKey: "owner",
    category: "umbrella",
    description: "Foldable maroon umbrella left by auditorium exit.",
    attributes: {
      brand: "Popy",
      color: "Maroon",
      material: "Nylon",
      condition: "Good",
      distinguishing_marks: ["Curved plastic handle"],
      public_summary: "Maroon foldable nylon umbrella.",
    },
    is_sensitive: false,
    latOffset: -0.0004,
    lngOffset: -0.0003,
    location_note: "Auditorium south door",
    hoursAgo: 36,
    status: "reported",
  },
  {
    id: "90000001-0000-4000-8000-000000000014",
    type: "found",
    ownerKey: "finder",
    category: "charger",
    description: "White 65W USB-C laptop power adapter with braided cable.",
    attributes: {
      brand: "Lenovo",
      color: "White",
      material: "Plastic",
      condition: "Good",
      distinguishing_marks: ["Braided USB-C cable"],
      public_summary: "White USB-C laptop charger with braided cable.",
    },
    is_sensitive: false,
    latOffset: 0.0005,
    lngOffset: 0.0004,
    location_note: "Left at a pickup point (Library Counter)",
    hoursAgo: 26,
    status: "reported",
  },
  {
    id: "90000001-0000-4000-8000-000000000015",
    type: "lost",
    ownerKey: "owner",
    category: "glasses",
    description: "Tortoiseshell reading glasses inside a hard brown case.",
    attributes: {
      brand: "Lenskart",
      color: "Brown",
      material: "Acetate",
      condition: "Good",
      distinguishing_marks: ["Hard brown case"],
      public_summary: "Brown reading glasses in hard protective case.",
    },
    is_sensitive: false,
    latOffset: 0.0,
    lngOffset: 0.0,
    location_note: "Cafeteria terrace",
    hoursAgo: 24,
    status: "reported",
  },
  {
    id: "90000001-0000-4000-8000-000000000016",
    type: "found",
    ownerKey: "finder",
    category: "water_bottle",
    description: "Clear plastic sports bottle with black flip cap.",
    attributes: {
      brand: "Nike",
      color: "Clear",
      material: "Plastic",
      condition: "Good",
      distinguishing_marks: ["Black flip cap"],
      public_summary: "Clear Nike plastic sports water bottle.",
    },
    is_sensitive: false,
    latOffset: 0.001,
    lngOffset: -0.0005,
    location_note: "Sports ground bleachers",
    hoursAgo: 15,
    status: "reported",
  },
  {
    id: "90000001-0000-4000-8000-000000000017",
    type: "lost",
    ownerKey: "owner",
    category: "usb_drive",
    description: "Silver 64GB metal flash drive on a black cord.",
    attributes: {
      brand: "SanDisk",
      color: "Silver",
      material: "Metal",
      condition: "Good",
      distinguishing_marks: ["Keyring loop"],
      public_summary: "Silver metal SanDisk 64GB USB drive.",
    },
    is_sensitive: false,
    latOffset: 0.0005,
    lngOffset: 0.0004,
    location_note: "Computer lab row 3",
    hoursAgo: 10,
    status: "reported",
  },
  {
    id: "90000001-0000-4000-8000-000000000018",
    type: "found",
    ownerKey: "finder",
    category: "notebook",
    description: "Blue hardcover engineering sketchbook found near art studio.",
    attributes: {
      brand: null,
      color: "Blue",
      material: "Paper",
      condition: "Good",
      distinguishing_marks: ["Elastic closure band"],
      public_summary: "Blue hardcover sketchbook with elastic band.",
    },
    is_sensitive: false,
    latOffset: 0.0002,
    lngOffset: 0.0009,
    location_note: "With me",
    hoursAgo: 8,
    status: "reported",
  },
  {
    id: "90000001-0000-4000-8000-000000000019",
    type: "lost",
    ownerKey: "owner",
    category: "jacket",
    description: "Charcoal grey zip-up hoodie left in seminar room.",
    attributes: {
      brand: "Decathlon",
      color: "Grey",
      material: "Cotton",
      condition: "Good",
      distinguishing_marks: ["Two front zip pockets"],
      public_summary: "Grey zip-up cotton hoodie left in seminar room.",
    },
    is_sensitive: false,
    latOffset: -0.0004,
    lngOffset: -0.0003,
    location_note: "Seminar hall B",
    hoursAgo: 6,
    status: "reported",
  },
  {
    id: "90000001-0000-4000-8000-000000000020",
    type: "found",
    ownerKey: "finder",
    category: "keys",
    description: "Hostel room key with yellow plastic tag.",
    attributes: {
      brand: null,
      color: "Yellow",
      material: "Metal",
      condition: "Good",
      distinguishing_marks: ["Yellow tag"],
      public_summary: "Single metal key attached to a yellow plastic tag.",
    },
    is_sensitive: false,
    latOffset: -0.0009,
    lngOffset: -0.0009,
    location_note: "Left at a pickup point (Main Gate)",
    hoursAgo: 4,
    status: "reported",
  },
];

async function ensureDemoUser(
  admin: SupabaseClient,
  params: {
    email: string;
    password: string;
    fullName: string;
    role: "user" | "admin";
  }
): Promise<string> {
  const { data: listData, error: listError } =
    await admin.auth.admin.listUsers({
      page: 1,
      perPage: 1000,
    });
  if (listError) {
    throw new Error(`Failed to list users: ${listError.message}`);
  }

  const existing = listData.users.find(
    (u) => u.email?.toLowerCase() === params.email.toLowerCase()
  );

  let userId: string;
  if (existing) {
    userId = existing.id;
  } else {
    const { data: created, error: createError } =
      await admin.auth.admin.createUser({
        email: params.email,
        password: params.password,
        email_confirm: true,
        user_metadata: { full_name: params.fullName },
      });
    if (createError || !created.user) {
      throw new Error(
        `Failed to create demo user ${params.email}: ${createError?.message}`
      );
    }
    userId = created.user.id;
  }

  // Ensure profile exists and role is synced (using service role)
  await admin.from("profiles").upsert(
    {
      id: userId,
      full_name: params.fullName,
      role: params.role,
    },
    { onConflict: "id" }
  );

  return userId;
}

async function main() {
  if (process.env.NODE_ENV === "production") {
    console.error("Refusing to run demo seed script in production.");
    process.exit(1);
  }

  loadLocalEnv();
  const parsed = seedEnvSchema.safeParse({
    NEXT_PUBLIC_SUPABASE_URL: process.env.NEXT_PUBLIC_SUPABASE_URL,
    SUPABASE_SERVICE_ROLE_KEY: process.env.SUPABASE_SERVICE_ROLE_KEY,
    GEMINI_API_KEY: process.env.GEMINI_API_KEY,
    GEMINI_EMBEDDING_MODEL: process.env.GEMINI_EMBEDDING_MODEL,
    DEMO_PASSWORD: process.env.DEMO_PASSWORD,
  });

  if (!parsed.success) {
    const keys = parsed.error.issues.map((i) => i.path.join(".")).join(", ");
    console.error(`Missing or invalid env variable(s) for seed: ${keys}`);
    process.exit(1);
  }

  const env = parsed.data;
  const admin = createClient(
    env.NEXT_PUBLIC_SUPABASE_URL,
    env.SUPABASE_SERVICE_ROLE_KEY,
    {
      auth: { autoRefreshToken: false, persistSession: false },
    }
  );
  const ai = new GoogleGenAI({ apiKey: env.GEMINI_API_KEY });

  console.log("Creating/verifying 3 demo accounts...");
  const ownerId = await ensureDemoUser(admin, {
    email: "demo.owner@campus.local",
    password: env.DEMO_PASSWORD,
    fullName: "Demo Owner",
    role: "user",
  });
  const finderId = await ensureDemoUser(admin, {
    email: "demo.finder@campus.local",
    password: env.DEMO_PASSWORD,
    fullName: "Demo Finder",
    role: "user",
  });
  const adminId = await ensureDemoUser(admin, {
    email: "demo.admin@campus.local",
    password: env.DEMO_PASSWORD,
    fullName: "Demo ID Desk Admin",
    role: "admin",
  });

  const userIdByKey = {
    owner: ownerId,
    finder: finderId,
    admin: adminId,
  };

  console.log(`Seeding ${DEMO_ITEMS.length} demo items (text-only)...`);
  const nowMs = Date.now();

  for (const item of DEMO_ITEMS) {
    const { data: existingItem } = await admin
      .from("items")
      .select("id, embedding")
      .eq("id", item.id)
      .maybeSingle();

    let vectorString: string | null = null;
    if (existingItem?.embedding) {
      vectorString = null;
    } else {
      const textToEmbed = [
        `Category: ${item.category}`,
        item.attributes.brand ? `Brand: ${item.attributes.brand}` : "",
        item.attributes.color ? `Color: ${item.attributes.color}` : "",
        item.attributes.material ? `Material: ${item.attributes.material}` : "",
        `Summary: ${item.attributes.public_summary}`,
        `Description: ${item.description}`,
      ]
        .filter(Boolean)
        .join("\n");

      const embedResponse = await ai.models.embedContent({
        model: env.GEMINI_EMBEDDING_MODEL,
        contents: textToEmbed,
        config: { outputDimensionality: EMBEDDING_DIMS },
      });

      const values = embedResponse.embeddings?.[0]?.values;
      if (!values || values.length !== EMBEDDING_DIMS) {
        throw new Error(`Invalid embedding length for seed item ${item.id}`);
      }
      vectorString = `[${values.join(",")}]`;
      await sleep(EMBED_DELAY_MS);
    }

    const eventIso = new Date(nowMs - item.hoursAgo * 3_600_000).toISOString();
    const payload: Record<string, unknown> = {
      id: item.id,
      type: item.type,
      user_id: userIdByKey[item.ownerKey],
      category: item.category,
      description: item.description,
      attributes: item.attributes,
      is_sensitive: item.is_sensitive,
      public_image_path: null,
      lat: DEFAULT_MAP_CENTER.lat + item.latOffset,
      lng: DEFAULT_MAP_CENTER.lng + item.lngOffset,
      location_note: item.location_note,
      event_time: eventIso,
      time_window_end:
        item.type === "lost"
          ? new Date(
              nowMs - Math.max(0, item.hoursAgo - 2) * 3_600_000
            ).toISOString()
          : null,
      status: item.status,
      escalation_reason: item.escalation_reason ?? null,
      created_at: eventIso,
    };

    if (vectorString) {
      payload.embedding = vectorString;
    }

    const { error: upsertErr } = await admin
      .from("items")
      .upsert(payload, { onConflict: "id" });

    if (upsertErr) {
      throw new Error(`Failed seeding item ${item.id}: ${upsertErr.message}`);
    }

    await admin.from("item_secrets").upsert(
      {
        item_id: item.id,
        hidden_details:
          item.type === "found" && !item.is_sensitive
            ? [
                {
                  detail: "Small demo sticker on base",
                  question: "Is there any sticker or mark on the base?",
                  box: null,
                },
              ]
            : [],
        private_image_path: null,
        owner_private_notes: { text: "Demo private verification note" },
      },
      { onConflict: "item_id" }
    );
  }

  // Seed matches, verifications, and completed handovers for dashboard metrics
  const { data: pickupPoints } = await admin
    .from("pickup_points")
    .select("id, name")
    .limit(1);
  const firstPickupId = pickupPoints?.[0]?.id ?? null;

  const seededMatches = [
    {
      id: "91000001-0000-4000-8000-000000000001",
      lost_id: "90000001-0000-4000-8000-000000000001",
      found_id: "90000001-0000-4000-8000-000000000002",
      score: 91,
      status: "returned",
      reasons: {
        reasons: [
          "Both are navy blue Milton stainless steel bottles.",
          "Found 12 m from where it was lost in the library.",
        ],
        distance_km: 0.012,
      },
    },
    {
      id: "91000001-0000-4000-8000-000000000002",
      lost_id: "90000001-0000-4000-8000-000000000003",
      found_id: "90000001-0000-4000-8000-000000000004",
      score: 88,
      status: "returned",
      reasons: {
        reasons: [
          "Both describe a grey Casio fx-991EX calculator.",
          "Found in the same lecture block 4 hours later.",
        ],
        distance_km: 0.015,
      },
    },
    {
      id: "91000001-0000-4000-8000-000000000003",
      lost_id: "90000001-0000-4000-8000-000000000005",
      found_id: "90000001-0000-4000-8000-000000000006",
      score: 84,
      status: "suggested",
      reasons: {
        reasons: [
          "Both are olive green Wildcraft canvas backpacks.",
          "Found near Student Center 2 hours later.",
        ],
        distance_km: 0.014,
      },
    },
    {
      id: "91000001-0000-4000-8000-000000000004",
      lost_id: "90000001-0000-4000-8000-000000000007",
      found_id: "90000001-0000-4000-8000-000000000008",
      score: 74,
      status: "suggested",
      reasons: {
        reasons: [
          "Both are white Sony wireless headphones.",
          "Found near central plaza 2 hours later.",
        ],
        distance_km: 0.015,
      },
    },
  ];

  for (const m of seededMatches) {
    await admin.from("matches").upsert(m, { onConflict: "id" });
  }

  await admin.from("verifications").upsert(
    [
      {
        id: "92000001-0000-4000-8000-000000000001",
        match_id: "91000001-0000-4000-8000-000000000001",
        claimant_id: ownerId,
        questions: ["Is there any sticker or mark on the base?"],
        answers: ["Yes, a small demo sticker"],
        score: 95,
        result: "passed",
        attempts: 1,
      },
      {
        id: "92000001-0000-4000-8000-000000000002",
        match_id: "91000001-0000-4000-8000-000000000002",
        claimant_id: ownerId,
        questions: ["Is there any sticker or mark on the base?"],
        answers: ["Small sticker inside the cover"],
        score: 90,
        result: "passed",
        attempts: 1,
      },
    ],
    { onConflict: "id" }
  );

  await admin.from("handovers").upsert(
    [
      {
        id: "93000001-0000-4000-8000-000000000001",
        match_id: "91000001-0000-4000-8000-000000000001",
        pickup_point_id: firstPickupId,
        token_hash: crypto
          .createHash("sha256")
          .update("SEEDTOKEN001")
          .digest("hex"),
        scheduled_time: new Date(nowMs - 60 * 3_600_000).toISOString(),
        status: "completed",
        used_at: new Date(nowMs - 58 * 3_600_000).toISOString(),
      },
      {
        id: "93000001-0000-4000-8000-000000000002",
        match_id: "91000001-0000-4000-8000-000000000002",
        pickup_point_id: firstPickupId,
        token_hash: crypto
          .createHash("sha256")
          .update("SEEDTOKEN002")
          .digest("hex"),
        scheduled_time: new Date(nowMs - 40 * 3_600_000).toISOString(),
        status: "completed",
        used_at: new Date(nowMs - 38 * 3_600_000).toISOString(),
      },
    ],
    { onConflict: "id" }
  );

  console.log("Demo seed completed successfully.");
  console.log(
    "Demo accounts: demo.owner@campus.local, demo.finder@campus.local, demo.admin@campus.local"
  );
}

main().catch((err) => {
  console.error("Seed failed:", err instanceof Error ? err.message : err);
  process.exit(1);
});
