CREATE TABLE "word_forms" (
	"form" text PRIMARY KEY NOT NULL,
	"norm" text NOT NULL,
	"lemma_id" bigint,
	"analysis" jsonb,
	"freq" integer DEFAULT 0 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
DROP INDEX "dictionary_entries_lemma_lexicon_uq";--> statement-breakpoint
ALTER TABLE "dictionary_entries" ADD COLUMN "root_key" text;--> statement-breakpoint
ALTER TABLE "dictionary_entries" ADD COLUMN "lemma_norm" text NOT NULL;--> statement-breakpoint
ALTER TABLE "dictionary_entries" ADD COLUMN "entry_key" text NOT NULL;--> statement-breakpoint
ALTER TABLE "dictionary_entries" ADD COLUMN "position" integer;--> statement-breakpoint
ALTER TABLE "dictionary_entries" ADD COLUMN "definition_en" text;--> statement-breakpoint
ALTER TABLE "dictionary_entries" ADD COLUMN "freq" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "word_forms" ADD CONSTRAINT "word_forms_lemma_id_dictionary_entries_id_fk" FOREIGN KEY ("lemma_id") REFERENCES "public"."dictionary_entries"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "word_forms_norm_idx" ON "word_forms" USING btree ("norm");--> statement-breakpoint
CREATE INDEX "word_forms_lemma_idx" ON "word_forms" USING btree ("lemma_id");--> statement-breakpoint
CREATE INDEX "dictionary_entries_root_key_idx" ON "dictionary_entries" USING btree ("root_key","lexicon");--> statement-breakpoint
CREATE UNIQUE INDEX "dictionary_entries_lexicon_key_uq" ON "dictionary_entries" USING btree ("lexicon","entry_key");--> statement-breakpoint
CREATE INDEX "dictionary_entries_lemma_norm_trgm_idx" ON "dictionary_entries" USING gin ("lemma_norm" gin_trgm_ops);