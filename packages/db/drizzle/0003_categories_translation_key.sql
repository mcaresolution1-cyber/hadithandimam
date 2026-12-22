ALTER TYPE "public"."book_category" ADD VALUE 'aqaid';--> statement-breakpoint
ALTER TYPE "public"."book_category" ADD VALUE 'rijal';--> statement-breakpoint
ALTER TYPE "public"."book_category" ADD VALUE 'usul';--> statement-breakpoint
ALTER TYPE "public"."book_category" ADD VALUE 'language';--> statement-breakpoint
DROP INDEX "translations_entity_lang_translator_uq";--> statement-breakpoint
ALTER TABLE "translations" ALTER COLUMN "translator" SET DEFAULT '';--> statement-breakpoint
UPDATE "translations" SET "translator" = '' WHERE "translator" IS NULL;--> statement-breakpoint
ALTER TABLE "translations" ALTER COLUMN "translator" SET NOT NULL;--> statement-breakpoint
ALTER TABLE "translations" ADD CONSTRAINT "translations_entity_lang_translator_uq" UNIQUE("entity_type","entity_id","lang","translator","origin");