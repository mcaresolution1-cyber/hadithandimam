ALTER TABLE "dictionary_entries" ADD COLUMN "gloss_ur_model" text;--> statement-breakpoint
ALTER TABLE "dictionary_entries" ADD COLUMN "translit" text;--> statement-breakpoint
CREATE INDEX "dictionary_entries_translit_trgm_idx" ON "dictionary_entries" USING gin ("translit" gin_trgm_ops);