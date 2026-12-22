ALTER TABLE "audio_tracks" ADD COLUMN "voice" text;--> statement-breakpoint
ALTER TABLE "audio_tracks" ADD COLUMN "text_hash" text;--> statement-breakpoint
ALTER TABLE "audio_tracks" ADD COLUMN "mime" text DEFAULT 'audio/mpeg' NOT NULL;--> statement-breakpoint
ALTER TABLE "audio_tracks" ADD COLUMN "size_bytes" integer;--> statement-breakpoint
CREATE UNIQUE INDEX "audio_tracks_tts_uq" ON "audio_tracks" USING btree ("entity_type","entity_id","lang","voice","text_hash") WHERE kind = 'tts';--> statement-breakpoint
CREATE INDEX "audio_tracks_review_idx" ON "audio_tracks" USING btree ("review_status","created_at");