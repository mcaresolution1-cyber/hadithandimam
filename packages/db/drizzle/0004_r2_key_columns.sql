-- Drizzle's snake_case turned coverR2Key into cover_r_2_key; give both R2 columns their intended names.
ALTER TABLE "books" RENAME COLUMN "cover_r_2_key" TO "cover_r2_key";--> statement-breakpoint
ALTER TABLE "pdf_pages" RENAME COLUMN "image_r_2_key" TO "image_r2_key";
