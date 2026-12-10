import Image from "next/image";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { Suspense } from "react";
import { z } from "zod";
import { AdminResolveForm } from "@/components/AdminResolveForm";
import { ADMIN_PRIVATE_SIGNED_URL_TTL_SECONDS } from "@/lib/config";
import { createAdminClient, createClient } from "@/lib/supabase/server";

const uuidSchema = z.string().uuid();

async function AdminItemDetailContent({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  if (!uuidSchema.safeParse(id).success) {
    notFound();
  }

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    redirect("/login");
  }

  const { data: profile } = await supabase
    .from("profiles")
    .select("role")
    .eq("id", user.id)
    .maybeSingle();

  if (profile?.role !== "admin") {
    notFound();
  }

  const admin = createAdminClient();
  const [{ data: item }, { data: secrets }] = await Promise.all([
    admin
      .from("items")
      .select(
        "id, type, category, description, attributes, is_sensitive, location_note, event_time, time_window_end, status, escalation_reason, created_at"
      )
      .eq("id", id)
      .maybeSingle(),
    admin
      .from("item_secrets")
      .select("private_image_path")
      .eq("item_id", id)
      .maybeSingle(),
  ]);

  if (!item) {
    notFound();
  }

  let privateImageUrl: string | null = null;
  if (secrets?.private_image_path) {
    const { data: signed } = await admin.storage
      .from("private-images")
      .createSignedUrl(
        secrets.private_image_path,
        ADMIN_PRIVATE_SIGNED_URL_TTL_SECONDS
      );

    if (signed?.signedUrl) {
      privateImageUrl = signed.signedUrl;
      await admin.from("agent_logs").insert({
        case_id: item.id,
        agent: "admin",
        action: "viewed_private_image",
        output: { adminId: user.id },
      });
    }
  }

  return (
    <div className="space-y-6">
      <div>
        <Link
          href="/admin"
          className="inline-flex min-h-[44px] items-center text-sm font-medium text-indigo-600 hover:text-indigo-700"
        >
          &larr; Back to Escalation Queue
        </Link>
      </div>

      <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm sm:p-8">
        <div className="grid grid-cols-1 gap-6 md:grid-cols-2">
          <div className="space-y-2">
            <h2 className="text-sm font-semibold uppercase tracking-wide text-slate-500">
              Private Original Image (5-min admin signed URL)
            </h2>
            <div className="relative h-72 overflow-hidden rounded-xl border border-slate-200 bg-slate-100">
              {privateImageUrl ? (
                <Image
                  src={privateImageUrl}
                  alt="Private original item photo for admin review"
                  fill
                  sizes="(max-width: 768px) 100vw, 50vw"
                  className="object-contain"
                />
              ) : (
                <div className="flex h-full items-center justify-center px-4 text-xs font-medium text-slate-500">
                  No private image attached to this report
                </div>
              )}
            </div>
          </div>

          <div className="space-y-4">
            <div className="flex flex-wrap items-center gap-2">
              <span
                className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-semibold uppercase ${
                  item.type === "lost"
                    ? "bg-rose-100 text-rose-800"
                    : "bg-emerald-100 text-emerald-800"
                }`}
              >
                {item.type}
              </span>
              <span className="rounded-full border border-amber-300 bg-amber-100 px-2.5 py-0.5 text-xs font-semibold capitalize text-amber-900">
                {item.status}
              </span>
              {item.is_sensitive ? (
                <span className="rounded-full bg-red-100 px-2.5 py-0.5 text-xs font-semibold text-red-800">
                  Sensitive
                </span>
              ) : null}
            </div>

            <div>
              <h1 className="text-2xl font-bold capitalize text-slate-900">
                {item.category || "Escalated Item"}
              </h1>
              <p className="mt-2 text-sm text-slate-700">
                {item.description || "No public description"}
              </p>
            </div>

            {item.escalation_reason ? (
              <div className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-xs font-medium text-amber-900">
                Escalation reason: {item.escalation_reason}
              </div>
            ) : null}

            <dl className="grid grid-cols-1 gap-2 border-t border-slate-100 pt-3 text-xs">
              {item.location_note ? (
                <div>
                  <dt className="font-medium text-slate-500">Location note</dt>
                  <dd className="text-slate-900">{item.location_note}</dd>
                </div>
              ) : null}
              {item.event_time ? (
                <div>
                  <dt className="font-medium text-slate-500">Reported time</dt>
                  <dd className="text-slate-900">
                    {new Date(item.event_time).toLocaleString()}
                  </dd>
                </div>
              ) : null}
            </dl>
          </div>
        </div>
      </section>

      <AdminResolveForm
        itemId={item.id}
        isSensitive={Boolean(item.is_sensitive)}
        currentStatus={item.status}
      />
    </div>
  );
}

export default function AdminItemDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  return (
    <main className="mx-auto max-w-5xl px-4 py-8 sm:px-6 sm:py-12">
      <Suspense
        fallback={
          <div className="rounded-2xl border border-slate-200 bg-white p-8 text-sm text-slate-500">
            Loading escalated item...
          </div>
        }
      >
        <AdminItemDetailContent params={params} />
      </Suspense>
    </main>
  );
}
