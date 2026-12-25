ALTER TABLE "pdf_files" ADD COLUMN "ingest_log" jsonb DEFAULT '[]'::jsonb NOT NULL;--> statement-breakpoint
ALTER TABLE "pdf_files" ADD COLUMN "ingested_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "pdf_pages" ADD COLUMN "thumb_r2_key" text;--> statement-breakpoint
ALTER TABLE "pdf_pages" ADD COLUMN "reviewed_by" uuid;--> statement-breakpoint
ALTER TABLE "pdf_pages" ADD COLUMN "reviewed_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "pdf_pages" ADD CONSTRAINT "pdf_pages_reviewed_by_users_id_fk" FOREIGN KEY ("reviewed_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;