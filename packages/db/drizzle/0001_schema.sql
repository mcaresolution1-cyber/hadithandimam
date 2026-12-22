CREATE TYPE "public"."audio_kind" AS ENUM('human', 'tts');--> statement-breakpoint
CREATE TYPE "public"."book_category" AS ENUM('hadith', 'quran_tafsir', 'duas', 'history', 'fiqh', 'akhlaq', 'pdf');--> statement-breakpoint
CREATE TYPE "public"."book_kind" AS ENUM('structured', 'text', 'pdf');--> statement-breakpoint
CREATE TYPE "public"."dua_category" AS ENUM('dua', 'ziyarat');--> statement-breakpoint
CREATE TYPE "public"."entity_type" AS ENUM('book', 'volume', 'section', 'chapter', 'hadith', 'book_page', 'pdf_page', 'ayah', 'surah', 'dua', 'narrator');--> statement-breakpoint
CREATE TYPE "public"."grade_code" AS ENUM('sahih', 'muwaththaq', 'hasan', 'daif', 'majhul', 'mursal');--> statement-breakpoint
CREATE TYPE "public"."ingest_status" AS ENUM('queued', 'extracting', 'ocr', 'review', 'indexed', 'failed');--> statement-breakpoint
CREATE TYPE "public"."job_status" AS ENUM('queued', 'running', 'succeeded', 'failed');--> statement-breakpoint
CREATE TYPE "public"."permission_status" AS ENUM('cleared', 'pending', 'denied');--> statement-breakpoint
CREATE TYPE "public"."publish_status" AS ENUM('draft', 'review', 'published');--> statement-breakpoint
CREATE TYPE "public"."review_status" AS ENUM('pending', 'approved', 'rejected');--> statement-breakpoint
CREATE TYPE "public"."submission_kind" AS ENUM('correction', 'translation', 'book', 'pdf');--> statement-breakpoint
CREATE TYPE "public"."token_type" AS ENUM('email_verify', 'password_reset', 'otp');--> statement-breakpoint
CREATE TYPE "public"."translation_origin" AS ENUM('published', 'machine', 'community');--> statement-breakpoint
CREATE TYPE "public"."user_role" AS ENUM('reader', 'contributor', 'reviewer', 'admin');--> statement-breakpoint
CREATE TABLE "authors" (
	"id" bigint PRIMARY KEY GENERATED ALWAYS AS IDENTITY (sequence name "authors_id_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 9223372036854775807 START WITH 1 CACHE 1),
	"name_ar" text,
	"name_en" text,
	"name_ur" text,
	"death_year_ah" integer,
	"bio_md" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "sources" (
	"id" bigint PRIMARY KEY GENERATED ALWAYS AS IDENTITY (sequence name "sources_id_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 9223372036854775807 START WITH 1 CACHE 1),
	"key" text NOT NULL,
	"name" text NOT NULL,
	"url" text,
	"license" text,
	"attribution_text" text,
	"terms_url" text,
	"imported_at" timestamp with time zone,
	"checksum" text,
	"commercial_ok" boolean DEFAULT false NOT NULL,
	"permission_status" "permission_status" DEFAULT 'pending' NOT NULL,
	"notes" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "book_pages" (
	"id" bigint PRIMARY KEY GENERATED ALWAYS AS IDENTITY (sequence name "book_pages_id_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 9223372036854775807 START WITH 1 CACHE 1),
	"book_id" bigint NOT NULL,
	"volume_id" bigint,
	"chapter_id" bigint,
	"page_no" integer NOT NULL,
	"text_ar" text NOT NULL,
	"text_ar_norm" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "book_pages_book_volume_page_uq" UNIQUE NULLS NOT DISTINCT("book_id","volume_id","page_no")
);
--> statement-breakpoint
CREATE TABLE "books" (
	"id" bigint PRIMARY KEY GENERATED ALWAYS AS IDENTITY (sequence name "books_id_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 9223372036854775807 START WITH 1 CACHE 1),
	"slug" text NOT NULL,
	"title_ar" text,
	"title_en" text,
	"title_ur" text,
	"author_id" bigint,
	"category" "book_category" NOT NULL,
	"kind" "book_kind" NOT NULL,
	"century_ah" integer,
	"description_md" text,
	"cover_r_2_key" text,
	"source_id" bigint,
	"license" text,
	"status" "publish_status" DEFAULT 'draft' NOT NULL,
	"content_version" integer DEFAULT 1 NOT NULL,
	"external_ids" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "chapters" (
	"id" bigint PRIMARY KEY GENERATED ALWAYS AS IDENTITY (sequence name "chapters_id_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 9223372036854775807 START WITH 1 CACHE 1),
	"section_id" bigint NOT NULL,
	"number" integer NOT NULL,
	"title_ar" text,
	"title_en" text,
	"title_ur" text,
	"external_ids" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "hadith" (
	"id" bigint PRIMARY KEY GENERATED ALWAYS AS IDENTITY (sequence name "hadith_id_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 9223372036854775807 START WITH 1 CACHE 1),
	"chapter_id" bigint NOT NULL,
	"number" integer NOT NULL,
	"number_in_book" integer,
	"isnad_ar" text,
	"matn_ar" text,
	"text_ar_full" text NOT NULL,
	"text_ar_norm" text NOT NULL,
	"footnotes" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"quran_refs" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"source_ref" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"external_ids" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "sections" (
	"id" bigint PRIMARY KEY GENERATED ALWAYS AS IDENTITY (sequence name "sections_id_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 9223372036854775807 START WITH 1 CACHE 1),
	"volume_id" bigint NOT NULL,
	"number" integer NOT NULL,
	"title_ar" text,
	"title_en" text,
	"title_ur" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "volumes" (
	"id" bigint PRIMARY KEY GENERATED ALWAYS AS IDENTITY (sequence name "volumes_id_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 9223372036854775807 START WITH 1 CACHE 1),
	"book_id" bigint NOT NULL,
	"number" integer NOT NULL,
	"title_ar" text,
	"title_en" text,
	"external_ids" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "translations" (
	"id" bigint PRIMARY KEY GENERATED ALWAYS AS IDENTITY (sequence name "translations_id_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 9223372036854775807 START WITH 1 CACHE 1),
	"entity_type" "entity_type" NOT NULL,
	"entity_id" bigint NOT NULL,
	"lang" text NOT NULL,
	"text" text NOT NULL,
	"translator" text,
	"origin" "translation_origin" NOT NULL,
	"model" text,
	"glossary_version" text,
	"review_status" "review_status" DEFAULT 'pending' NOT NULL,
	"reviewed_by" uuid,
	"reviewed_at" timestamp with time zone,
	"source_id" bigint,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "graders" (
	"id" bigint PRIMARY KEY GENERATED ALWAYS AS IDENTITY (sequence name "graders_id_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 9223372036854775807 START WITH 1 CACHE 1),
	"name_ar" text,
	"name_en" text NOT NULL,
	"work_title" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "gradings" (
	"id" bigint PRIMARY KEY GENERATED ALWAYS AS IDENTITY (sequence name "gradings_id_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 9223372036854775807 START WITH 1 CACHE 1),
	"hadith_id" bigint NOT NULL,
	"grader_id" bigint NOT NULL,
	"grade_ar" text,
	"grade_en" text,
	"grade_code" "grade_code",
	"reference" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "isnad_links" (
	"hadith_id" bigint NOT NULL,
	"position" integer NOT NULL,
	"narrator_id" bigint,
	"raw_name_ar" text NOT NULL,
	CONSTRAINT "isnad_links_hadith_id_position_pk" PRIMARY KEY("hadith_id","position")
);
--> statement-breakpoint
CREATE TABLE "narrator_opinions" (
	"id" bigint PRIMARY KEY GENERATED ALWAYS AS IDENTITY (sequence name "narrator_opinions_id_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 9223372036854775807 START WITH 1 CACHE 1),
	"narrator_id" bigint NOT NULL,
	"scholar" text NOT NULL,
	"verdict" text NOT NULL,
	"source_ref" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "narrators" (
	"id" bigint PRIMARY KEY GENERATED ALWAYS AS IDENTITY (sequence name "narrators_id_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 9223372036854775807 START WITH 1 CACHE 1),
	"name_ar" text NOT NULL,
	"name_en" text,
	"kunya" text,
	"laqab" text,
	"death_year_ah" integer,
	"tabaqa" integer,
	"bio_md" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "chunks" (
	"id" bigint PRIMARY KEY GENERATED ALWAYS AS IDENTITY (sequence name "chunks_id_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 9223372036854775807 START WITH 1 CACHE 1),
	"entity_type" "entity_type" NOT NULL,
	"entity_id" bigint NOT NULL,
	"lang" text NOT NULL,
	"content" text NOT NULL,
	"citation" jsonb NOT NULL,
	"embedding" vector(768),
	"embedding_model" text,
	"tsv" "tsvector" GENERATED ALWAYS AS (to_tsvector('simple', content)) STORED,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "pdf_files" (
	"id" bigint PRIMARY KEY GENERATED ALWAYS AS IDENTITY (sequence name "pdf_files_id_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 9223372036854775807 START WITH 1 CACHE 1),
	"book_id" bigint NOT NULL,
	"volume_id" bigint,
	"r2_key" text NOT NULL,
	"pages" integer,
	"has_text_layer" boolean,
	"language" text,
	"license" text,
	"edition" text,
	"publisher" text,
	"translator" text,
	"checksum" text,
	"uploaded_by" uuid,
	"ingest_status" "ingest_status" DEFAULT 'queued' NOT NULL,
	"ingest_error" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "pdf_pages" (
	"id" bigint PRIMARY KEY GENERATED ALWAYS AS IDENTITY (sequence name "pdf_pages_id_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 9223372036854775807 START WITH 1 CACHE 1),
	"pdf_id" bigint NOT NULL,
	"page_no" integer NOT NULL,
	"image_r_2_key" text,
	"ocr_text" text,
	"ocr_text_norm" text,
	"ocr_engine" text,
	"ocr_confidence" real,
	"ocr_lines" jsonb,
	"review_status" "review_status" DEFAULT 'pending' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "audio_tracks" (
	"id" bigint PRIMARY KEY GENERATED ALWAYS AS IDENTITY (sequence name "audio_tracks_id_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 9223372036854775807 START WITH 1 CACHE 1),
	"entity_type" "entity_type" NOT NULL,
	"entity_id" bigint NOT NULL,
	"lang" text NOT NULL,
	"narrator_name" text,
	"kind" "audio_kind" NOT NULL,
	"r2_key" text NOT NULL,
	"duration_s" integer,
	"timings" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"license" text,
	"review_status" "review_status" DEFAULT 'pending' NOT NULL,
	"uploaded_by" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "dictionary_entries" (
	"id" bigint PRIMARY KEY GENERATED ALWAYS AS IDENTITY (sequence name "dictionary_entries_id_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 9223372036854775807 START WITH 1 CACHE 1),
	"root" text,
	"lemma" text NOT NULL,
	"pattern" text,
	"pos" text,
	"lexicon" text NOT NULL,
	"definition_ar" text,
	"gloss_en" text,
	"gloss_ur" text,
	"source_id" bigint,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "glossary_terms" (
	"id" bigint PRIMARY KEY GENERATED ALWAYS AS IDENTITY (sequence name "glossary_terms_id_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 9223372036854775807 START WITH 1 CACHE 1),
	"term_ar" text NOT NULL,
	"preferred_ur" text,
	"preferred_en" text,
	"notes" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "word_index" (
	"lemma_id" bigint NOT NULL,
	"hadith_id" bigint NOT NULL,
	"token_pos" integer NOT NULL,
	CONSTRAINT "word_index_hadith_id_token_pos_pk" PRIMARY KEY("hadith_id","token_pos")
);
--> statement-breakpoint
CREATE TABLE "ayah_words" (
	"id" bigint PRIMARY KEY GENERATED ALWAYS AS IDENTITY (sequence name "ayah_words_id_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 9223372036854775807 START WITH 1 CACHE 1),
	"ayah_id" bigint NOT NULL,
	"position" integer NOT NULL,
	"text_ar" text NOT NULL,
	"transliteration" text,
	"translation_en" text,
	"translation_ur" text,
	"root" text,
	"lemma" text,
	"morphology" text
);
--> statement-breakpoint
CREATE TABLE "ayahs" (
	"id" bigint PRIMARY KEY GENERATED ALWAYS AS IDENTITY (sequence name "ayahs_id_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 9223372036854775807 START WITH 1 CACHE 1),
	"surah_id" bigint NOT NULL,
	"ayah_no" integer NOT NULL,
	"verse_key" text NOT NULL,
	"text_uthmani" text NOT NULL,
	"text_simple" text,
	"text_indopak" text,
	"text_norm" text NOT NULL,
	"source_id" bigint,
	"external_ids" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "duas" (
	"id" bigint PRIMARY KEY GENERATED ALWAYS AS IDENTITY (sequence name "duas_id_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 9223372036854775807 START WITH 1 CACHE 1),
	"slug" text NOT NULL,
	"title_ar" text,
	"title_en" text,
	"title_ur" text,
	"category" "dua_category" NOT NULL,
	"source_id" bigint,
	"segments" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"external_ids" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "surahs" (
	"id" bigint PRIMARY KEY GENERATED ALWAYS AS IDENTITY (sequence name "surahs_id_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 9223372036854775807 START WITH 1 CACHE 1),
	"number" integer NOT NULL,
	"name_ar" text NOT NULL,
	"name_en" text,
	"name_ur" text,
	"revelation_place" text,
	"ayah_count" integer NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "accounts" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"provider" text NOT NULL,
	"provider_account_id" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "sessions" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"token_hash" text NOT NULL,
	"client" text DEFAULT 'web' NOT NULL,
	"expires_at" timestamp with time zone NOT NULL,
	"revoked_at" timestamp with time zone,
	"ip" text,
	"user_agent" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"last_used_at" timestamp with time zone
);
--> statement-breakpoint
CREATE TABLE "users" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"email" text NOT NULL,
	"email_verified" boolean DEFAULT false NOT NULL,
	"password_hash" text,
	"name" text,
	"image" text,
	"role" "user_role" DEFAULT 'reader' NOT NULL,
	"locale" text DEFAULT 'en' NOT NULL,
	"disabled_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "verification_tokens" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"identifier" text NOT NULL,
	"token_hash" text NOT NULL,
	"type" "token_type" NOT NULL,
	"expires_at" timestamp with time zone NOT NULL,
	"attempts" integer DEFAULT 0 NOT NULL,
	"consumed_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "bookmarks" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"entity_type" "entity_type" NOT NULL,
	"entity_id" bigint NOT NULL,
	"collection_id" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"deleted_at" timestamp with time zone
);
--> statement-breakpoint
CREATE TABLE "collections" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"name" text NOT NULL,
	"is_public" boolean DEFAULT false NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"deleted_at" timestamp with time zone
);
--> statement-breakpoint
CREATE TABLE "downloads" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"entity_type" "entity_type" NOT NULL,
	"entity_id" bigint NOT NULL,
	"version" integer NOT NULL,
	"downloaded_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "highlights" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"entity_type" "entity_type" NOT NULL,
	"entity_id" bigint NOT NULL,
	"lang" text NOT NULL,
	"start" integer NOT NULL,
	"end" integer NOT NULL,
	"color" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"deleted_at" timestamp with time zone
);
--> statement-breakpoint
CREATE TABLE "notes" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"entity_type" "entity_type" NOT NULL,
	"entity_id" bigint NOT NULL,
	"body_md" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"deleted_at" timestamp with time zone
);
--> statement-breakpoint
CREATE TABLE "notifications" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"type" text NOT NULL,
	"payload" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"read_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "push_subscriptions" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"endpoint" text NOT NULL,
	"keys" jsonb NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "reading_history" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"entity_type" "entity_type" NOT NULL,
	"entity_id" bigint NOT NULL,
	"visited_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "reading_progress" (
	"user_id" uuid NOT NULL,
	"book_id" bigint NOT NULL,
	"last_entity_type" "entity_type" NOT NULL,
	"last_entity_id" bigint NOT NULL,
	"percent" real DEFAULT 0 NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "reading_progress_user_id_book_id_pk" PRIMARY KEY("user_id","book_id")
);
--> statement-breakpoint
CREATE TABLE "settings" (
	"user_id" uuid PRIMARY KEY NOT NULL,
	"theme" text DEFAULT 'auto' NOT NULL,
	"font_ar" text DEFAULT 'amiri' NOT NULL,
	"size_ar" integer DEFAULT 26 NOT NULL,
	"font_ur" text DEFAULT 'nastaliq' NOT NULL,
	"size_ur" integer DEFAULT 22 NOT NULL,
	"size_en" integer DEFAULT 18 NOT NULL,
	"line_spacing" real DEFAULT 2 NOT NULL,
	"layout" text DEFAULT 'stacked' NOT NULL,
	"numerals" text DEFAULT 'arabic' NOT NULL,
	"ui_locale" text DEFAULT 'en' NOT NULL,
	"translations_shown" jsonb DEFAULT '["en"]'::jsonb NOT NULL,
	"narrator_pref" text,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "ai_conversations" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid,
	"title" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "ai_queries" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"conversation_id" uuid,
	"user_id" uuid,
	"question" text NOT NULL,
	"question_hash" text NOT NULL,
	"lang" text,
	"answer" text,
	"citations" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"no_source" boolean DEFAULT false NOT NULL,
	"model" text,
	"feedback" integer,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "audit_log" (
	"id" bigint PRIMARY KEY GENERATED ALWAYS AS IDENTITY (sequence name "audit_log_id_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 9223372036854775807 START WITH 1 CACHE 1),
	"actor_id" uuid,
	"action" text NOT NULL,
	"entity_type" text NOT NULL,
	"entity_id" text,
	"before" jsonb,
	"after" jsonb,
	"at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "book_requests" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid,
	"title" text NOT NULL,
	"author" text,
	"votes" integer DEFAULT 1 NOT NULL,
	"status" text DEFAULT 'open' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "import_jobs" (
	"id" bigint PRIMARY KEY GENERATED ALWAYS AS IDENTITY (sequence name "import_jobs_id_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 9223372036854775807 START WITH 1 CACHE 1),
	"source_id" bigint,
	"kind" text NOT NULL,
	"params" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"status" "job_status" DEFAULT 'queued' NOT NULL,
	"stats" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"log" text,
	"started_at" timestamp with time zone,
	"finished_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "submissions" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"kind" "submission_kind" NOT NULL,
	"entity_type" "entity_type",
	"entity_id" bigint,
	"payload" jsonb NOT NULL,
	"status" "review_status" DEFAULT 'pending' NOT NULL,
	"reviewer_id" uuid,
	"reviewer_note" text,
	"decided_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "sync_diffs" (
	"id" bigint PRIMARY KEY GENERATED ALWAYS AS IDENTITY (sequence name "sync_diffs_id_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 9223372036854775807 START WITH 1 CACHE 1),
	"source_id" bigint NOT NULL,
	"entity_type" "entity_type" NOT NULL,
	"entity_id" bigint,
	"diff" jsonb NOT NULL,
	"status" "review_status" DEFAULT 'pending' NOT NULL,
	"decided_by" uuid,
	"decided_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "book_pages" ADD CONSTRAINT "book_pages_book_id_books_id_fk" FOREIGN KEY ("book_id") REFERENCES "public"."books"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "book_pages" ADD CONSTRAINT "book_pages_volume_id_volumes_id_fk" FOREIGN KEY ("volume_id") REFERENCES "public"."volumes"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "book_pages" ADD CONSTRAINT "book_pages_chapter_id_chapters_id_fk" FOREIGN KEY ("chapter_id") REFERENCES "public"."chapters"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "books" ADD CONSTRAINT "books_author_id_authors_id_fk" FOREIGN KEY ("author_id") REFERENCES "public"."authors"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "books" ADD CONSTRAINT "books_source_id_sources_id_fk" FOREIGN KEY ("source_id") REFERENCES "public"."sources"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "chapters" ADD CONSTRAINT "chapters_section_id_sections_id_fk" FOREIGN KEY ("section_id") REFERENCES "public"."sections"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "hadith" ADD CONSTRAINT "hadith_chapter_id_chapters_id_fk" FOREIGN KEY ("chapter_id") REFERENCES "public"."chapters"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "sections" ADD CONSTRAINT "sections_volume_id_volumes_id_fk" FOREIGN KEY ("volume_id") REFERENCES "public"."volumes"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "volumes" ADD CONSTRAINT "volumes_book_id_books_id_fk" FOREIGN KEY ("book_id") REFERENCES "public"."books"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "translations" ADD CONSTRAINT "translations_reviewed_by_users_id_fk" FOREIGN KEY ("reviewed_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "translations" ADD CONSTRAINT "translations_source_id_sources_id_fk" FOREIGN KEY ("source_id") REFERENCES "public"."sources"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "gradings" ADD CONSTRAINT "gradings_hadith_id_hadith_id_fk" FOREIGN KEY ("hadith_id") REFERENCES "public"."hadith"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "gradings" ADD CONSTRAINT "gradings_grader_id_graders_id_fk" FOREIGN KEY ("grader_id") REFERENCES "public"."graders"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "isnad_links" ADD CONSTRAINT "isnad_links_hadith_id_hadith_id_fk" FOREIGN KEY ("hadith_id") REFERENCES "public"."hadith"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "isnad_links" ADD CONSTRAINT "isnad_links_narrator_id_narrators_id_fk" FOREIGN KEY ("narrator_id") REFERENCES "public"."narrators"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "narrator_opinions" ADD CONSTRAINT "narrator_opinions_narrator_id_narrators_id_fk" FOREIGN KEY ("narrator_id") REFERENCES "public"."narrators"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "pdf_files" ADD CONSTRAINT "pdf_files_book_id_books_id_fk" FOREIGN KEY ("book_id") REFERENCES "public"."books"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "pdf_files" ADD CONSTRAINT "pdf_files_volume_id_volumes_id_fk" FOREIGN KEY ("volume_id") REFERENCES "public"."volumes"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "pdf_files" ADD CONSTRAINT "pdf_files_uploaded_by_users_id_fk" FOREIGN KEY ("uploaded_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "pdf_pages" ADD CONSTRAINT "pdf_pages_pdf_id_pdf_files_id_fk" FOREIGN KEY ("pdf_id") REFERENCES "public"."pdf_files"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "audio_tracks" ADD CONSTRAINT "audio_tracks_uploaded_by_users_id_fk" FOREIGN KEY ("uploaded_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "dictionary_entries" ADD CONSTRAINT "dictionary_entries_source_id_sources_id_fk" FOREIGN KEY ("source_id") REFERENCES "public"."sources"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "word_index" ADD CONSTRAINT "word_index_lemma_id_dictionary_entries_id_fk" FOREIGN KEY ("lemma_id") REFERENCES "public"."dictionary_entries"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "word_index" ADD CONSTRAINT "word_index_hadith_id_hadith_id_fk" FOREIGN KEY ("hadith_id") REFERENCES "public"."hadith"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "ayah_words" ADD CONSTRAINT "ayah_words_ayah_id_ayahs_id_fk" FOREIGN KEY ("ayah_id") REFERENCES "public"."ayahs"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "ayahs" ADD CONSTRAINT "ayahs_surah_id_surahs_id_fk" FOREIGN KEY ("surah_id") REFERENCES "public"."surahs"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "ayahs" ADD CONSTRAINT "ayahs_source_id_sources_id_fk" FOREIGN KEY ("source_id") REFERENCES "public"."sources"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "duas" ADD CONSTRAINT "duas_source_id_sources_id_fk" FOREIGN KEY ("source_id") REFERENCES "public"."sources"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "accounts" ADD CONSTRAINT "accounts_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "sessions" ADD CONSTRAINT "sessions_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "bookmarks" ADD CONSTRAINT "bookmarks_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "bookmarks" ADD CONSTRAINT "bookmarks_collection_id_collections_id_fk" FOREIGN KEY ("collection_id") REFERENCES "public"."collections"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "collections" ADD CONSTRAINT "collections_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "downloads" ADD CONSTRAINT "downloads_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "highlights" ADD CONSTRAINT "highlights_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "notes" ADD CONSTRAINT "notes_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "notifications" ADD CONSTRAINT "notifications_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "push_subscriptions" ADD CONSTRAINT "push_subscriptions_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "reading_history" ADD CONSTRAINT "reading_history_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "reading_progress" ADD CONSTRAINT "reading_progress_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "reading_progress" ADD CONSTRAINT "reading_progress_book_id_books_id_fk" FOREIGN KEY ("book_id") REFERENCES "public"."books"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "settings" ADD CONSTRAINT "settings_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "ai_conversations" ADD CONSTRAINT "ai_conversations_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "ai_queries" ADD CONSTRAINT "ai_queries_conversation_id_ai_conversations_id_fk" FOREIGN KEY ("conversation_id") REFERENCES "public"."ai_conversations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "ai_queries" ADD CONSTRAINT "ai_queries_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "audit_log" ADD CONSTRAINT "audit_log_actor_id_users_id_fk" FOREIGN KEY ("actor_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "book_requests" ADD CONSTRAINT "book_requests_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "import_jobs" ADD CONSTRAINT "import_jobs_source_id_sources_id_fk" FOREIGN KEY ("source_id") REFERENCES "public"."sources"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "submissions" ADD CONSTRAINT "submissions_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "submissions" ADD CONSTRAINT "submissions_reviewer_id_users_id_fk" FOREIGN KEY ("reviewer_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "sync_diffs" ADD CONSTRAINT "sync_diffs_source_id_sources_id_fk" FOREIGN KEY ("source_id") REFERENCES "public"."sources"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "sync_diffs" ADD CONSTRAINT "sync_diffs_decided_by_users_id_fk" FOREIGN KEY ("decided_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "authors_name_en_idx" ON "authors" USING btree ("name_en");--> statement-breakpoint
CREATE UNIQUE INDEX "sources_key_uq" ON "sources" USING btree ("key");--> statement-breakpoint
CREATE INDEX "book_pages_volume_idx" ON "book_pages" USING btree ("volume_id");--> statement-breakpoint
CREATE INDEX "book_pages_chapter_idx" ON "book_pages" USING btree ("chapter_id");--> statement-breakpoint
CREATE INDEX "book_pages_text_ar_norm_trgm_idx" ON "book_pages" USING gin ("text_ar_norm" gin_trgm_ops);--> statement-breakpoint
CREATE UNIQUE INDEX "books_slug_uq" ON "books" USING btree ("slug");--> statement-breakpoint
CREATE INDEX "books_author_idx" ON "books" USING btree ("author_id");--> statement-breakpoint
CREATE INDEX "books_source_idx" ON "books" USING btree ("source_id");--> statement-breakpoint
CREATE INDEX "books_category_status_idx" ON "books" USING btree ("category","status");--> statement-breakpoint
CREATE UNIQUE INDEX "chapters_section_number_uq" ON "chapters" USING btree ("section_id","number");--> statement-breakpoint
CREATE UNIQUE INDEX "hadith_chapter_number_uq" ON "hadith" USING btree ("chapter_id","number");--> statement-breakpoint
CREATE INDEX "hadith_text_ar_norm_trgm_idx" ON "hadith" USING gin ("text_ar_norm" gin_trgm_ops);--> statement-breakpoint
CREATE INDEX "hadith_external_ids_idx" ON "hadith" USING gin ("external_ids");--> statement-breakpoint
CREATE UNIQUE INDEX "sections_volume_number_uq" ON "sections" USING btree ("volume_id","number");--> statement-breakpoint
CREATE UNIQUE INDEX "volumes_book_number_uq" ON "volumes" USING btree ("book_id","number");--> statement-breakpoint
CREATE INDEX "translations_entity_lang_status_idx" ON "translations" USING btree ("entity_type","entity_id","lang","review_status");--> statement-breakpoint
CREATE UNIQUE INDEX "translations_entity_lang_translator_uq" ON "translations" USING btree ("entity_type","entity_id","lang",coalesce("translator", ''),"origin");--> statement-breakpoint
CREATE INDEX "translations_reviewed_by_idx" ON "translations" USING btree ("reviewed_by");--> statement-breakpoint
CREATE INDEX "translations_source_idx" ON "translations" USING btree ("source_id");--> statement-breakpoint
CREATE INDEX "translations_review_queue_idx" ON "translations" USING btree ("review_status","lang") WHERE "translations"."review_status" = 'pending';--> statement-breakpoint
CREATE UNIQUE INDEX "graders_name_en_uq" ON "graders" USING btree ("name_en");--> statement-breakpoint
CREATE UNIQUE INDEX "gradings_hadith_grader_uq" ON "gradings" USING btree ("hadith_id","grader_id");--> statement-breakpoint
CREATE INDEX "gradings_grader_idx" ON "gradings" USING btree ("grader_id");--> statement-breakpoint
CREATE INDEX "gradings_code_idx" ON "gradings" USING btree ("grade_code");--> statement-breakpoint
CREATE INDEX "isnad_links_narrator_idx" ON "isnad_links" USING btree ("narrator_id");--> statement-breakpoint
CREATE INDEX "narrator_opinions_narrator_idx" ON "narrator_opinions" USING btree ("narrator_id");--> statement-breakpoint
CREATE INDEX "narrators_name_ar_idx" ON "narrators" USING btree ("name_ar");--> statement-breakpoint
CREATE UNIQUE INDEX "chunks_entity_lang_uq" ON "chunks" USING btree ("entity_type","entity_id","lang");--> statement-breakpoint
CREATE INDEX "chunks_tsv_idx" ON "chunks" USING gin ("tsv");--> statement-breakpoint
CREATE INDEX "chunks_embedding_hnsw_idx" ON "chunks" USING hnsw ("embedding" vector_cosine_ops);--> statement-breakpoint
CREATE INDEX "pdf_files_book_idx" ON "pdf_files" USING btree ("book_id");--> statement-breakpoint
CREATE INDEX "pdf_files_volume_idx" ON "pdf_files" USING btree ("volume_id");--> statement-breakpoint
CREATE INDEX "pdf_files_uploaded_by_idx" ON "pdf_files" USING btree ("uploaded_by");--> statement-breakpoint
CREATE INDEX "pdf_files_ingest_status_idx" ON "pdf_files" USING btree ("ingest_status");--> statement-breakpoint
CREATE UNIQUE INDEX "pdf_pages_pdf_page_uq" ON "pdf_pages" USING btree ("pdf_id","page_no");--> statement-breakpoint
CREATE INDEX "pdf_pages_text_norm_trgm_idx" ON "pdf_pages" USING gin ("ocr_text_norm" gin_trgm_ops);--> statement-breakpoint
CREATE INDEX "pdf_pages_review_idx" ON "pdf_pages" USING btree ("review_status");--> statement-breakpoint
CREATE INDEX "audio_tracks_entity_idx" ON "audio_tracks" USING btree ("entity_type","entity_id","lang");--> statement-breakpoint
CREATE INDEX "audio_tracks_uploaded_by_idx" ON "audio_tracks" USING btree ("uploaded_by");--> statement-breakpoint
CREATE INDEX "dictionary_entries_root_idx" ON "dictionary_entries" USING btree ("root");--> statement-breakpoint
CREATE UNIQUE INDEX "dictionary_entries_lemma_lexicon_uq" ON "dictionary_entries" USING btree ("lemma","lexicon");--> statement-breakpoint
CREATE INDEX "dictionary_entries_source_idx" ON "dictionary_entries" USING btree ("source_id");--> statement-breakpoint
CREATE UNIQUE INDEX "glossary_terms_term_ar_uq" ON "glossary_terms" USING btree ("term_ar");--> statement-breakpoint
CREATE INDEX "word_index_lemma_idx" ON "word_index" USING btree ("lemma_id");--> statement-breakpoint
CREATE UNIQUE INDEX "ayah_words_ayah_position_uq" ON "ayah_words" USING btree ("ayah_id","position");--> statement-breakpoint
CREATE INDEX "ayah_words_root_idx" ON "ayah_words" USING btree ("root");--> statement-breakpoint
CREATE UNIQUE INDEX "ayahs_surah_ayah_uq" ON "ayahs" USING btree ("surah_id","ayah_no");--> statement-breakpoint
CREATE UNIQUE INDEX "ayahs_verse_key_uq" ON "ayahs" USING btree ("verse_key");--> statement-breakpoint
CREATE INDEX "ayahs_source_idx" ON "ayahs" USING btree ("source_id");--> statement-breakpoint
CREATE UNIQUE INDEX "duas_slug_uq" ON "duas" USING btree ("slug");--> statement-breakpoint
CREATE INDEX "duas_source_idx" ON "duas" USING btree ("source_id");--> statement-breakpoint
CREATE UNIQUE INDEX "surahs_number_uq" ON "surahs" USING btree ("number");--> statement-breakpoint
CREATE UNIQUE INDEX "accounts_provider_account_uq" ON "accounts" USING btree ("provider","provider_account_id");--> statement-breakpoint
CREATE INDEX "accounts_user_idx" ON "accounts" USING btree ("user_id");--> statement-breakpoint
CREATE UNIQUE INDEX "sessions_token_hash_uq" ON "sessions" USING btree ("token_hash");--> statement-breakpoint
CREATE INDEX "sessions_user_idx" ON "sessions" USING btree ("user_id");--> statement-breakpoint
CREATE UNIQUE INDEX "users_email_lower_uq" ON "users" USING btree (lower("email"));--> statement-breakpoint
CREATE INDEX "verification_tokens_identifier_type_idx" ON "verification_tokens" USING btree ("identifier","type");--> statement-breakpoint
CREATE UNIQUE INDEX "verification_tokens_token_hash_uq" ON "verification_tokens" USING btree ("token_hash");--> statement-breakpoint
CREATE UNIQUE INDEX "bookmarks_user_entity_uq" ON "bookmarks" USING btree ("user_id","entity_type","entity_id");--> statement-breakpoint
CREATE INDEX "bookmarks_collection_idx" ON "bookmarks" USING btree ("collection_id");--> statement-breakpoint
CREATE INDEX "collections_user_idx" ON "collections" USING btree ("user_id");--> statement-breakpoint
CREATE UNIQUE INDEX "downloads_user_entity_uq" ON "downloads" USING btree ("user_id","entity_type","entity_id");--> statement-breakpoint
CREATE INDEX "highlights_user_entity_idx" ON "highlights" USING btree ("user_id","entity_type","entity_id");--> statement-breakpoint
CREATE INDEX "notes_user_entity_idx" ON "notes" USING btree ("user_id","entity_type","entity_id");--> statement-breakpoint
CREATE INDEX "notifications_user_unread_idx" ON "notifications" USING btree ("user_id","created_at" DESC NULLS LAST) WHERE "notifications"."read_at" is null;--> statement-breakpoint
CREATE INDEX "notifications_user_idx" ON "notifications" USING btree ("user_id");--> statement-breakpoint
CREATE UNIQUE INDEX "push_subscriptions_endpoint_uq" ON "push_subscriptions" USING btree ("endpoint");--> statement-breakpoint
CREATE INDEX "push_subscriptions_user_idx" ON "push_subscriptions" USING btree ("user_id");--> statement-breakpoint
CREATE INDEX "reading_history_user_visited_idx" ON "reading_history" USING btree ("user_id","visited_at" DESC NULLS LAST);--> statement-breakpoint
CREATE INDEX "reading_progress_book_idx" ON "reading_progress" USING btree ("book_id");--> statement-breakpoint
CREATE INDEX "ai_conversations_user_idx" ON "ai_conversations" USING btree ("user_id");--> statement-breakpoint
CREATE INDEX "ai_queries_conversation_idx" ON "ai_queries" USING btree ("conversation_id");--> statement-breakpoint
CREATE INDEX "ai_queries_user_idx" ON "ai_queries" USING btree ("user_id");--> statement-breakpoint
CREATE INDEX "ai_queries_hash_idx" ON "ai_queries" USING btree ("question_hash");--> statement-breakpoint
CREATE INDEX "audit_log_actor_idx" ON "audit_log" USING btree ("actor_id");--> statement-breakpoint
CREATE INDEX "audit_log_entity_idx" ON "audit_log" USING btree ("entity_type","entity_id");--> statement-breakpoint
CREATE INDEX "audit_log_at_idx" ON "audit_log" USING btree ("at" DESC NULLS LAST);--> statement-breakpoint
CREATE INDEX "book_requests_user_idx" ON "book_requests" USING btree ("user_id");--> statement-breakpoint
CREATE INDEX "book_requests_votes_idx" ON "book_requests" USING btree ("votes");--> statement-breakpoint
CREATE INDEX "import_jobs_source_idx" ON "import_jobs" USING btree ("source_id");--> statement-breakpoint
CREATE INDEX "import_jobs_status_idx" ON "import_jobs" USING btree ("status");--> statement-breakpoint
CREATE INDEX "submissions_user_idx" ON "submissions" USING btree ("user_id");--> statement-breakpoint
CREATE INDEX "submissions_reviewer_idx" ON "submissions" USING btree ("reviewer_id");--> statement-breakpoint
CREATE INDEX "submissions_status_idx" ON "submissions" USING btree ("status","created_at");--> statement-breakpoint
CREATE INDEX "sync_diffs_source_idx" ON "sync_diffs" USING btree ("source_id");--> statement-breakpoint
CREATE INDEX "sync_diffs_decided_by_idx" ON "sync_diffs" USING btree ("decided_by");--> statement-breakpoint
CREATE INDEX "sync_diffs_status_idx" ON "sync_diffs" USING btree ("status");