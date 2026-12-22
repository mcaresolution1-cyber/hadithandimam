import { z } from 'zod';

/** Every schema with an id becomes a named component in the OpenAPI document. */
export const ErrorBody = z
  .object({
    error: z.object({
      code: z.enum([
        'bad_request',
        'conflict',
        'not_found',
        'rate_limited',
        'unauthorized',
        'forbidden',
        'too_large',
        'unavailable',
        'internal',
      ]),
      message: z.string(),
      details: z.unknown().optional(),
      requestId: z.string().optional(),
    }),
  })
  .meta({ id: 'Error' });

export const Titles = z
  .object({ ar: z.string().nullable(), en: z.string().nullable(), ur: z.string().nullable() })
  .meta({ id: 'Titles' });

export const SourceCredit = z
  .object({
    key: z.string(),
    name: z.string(),
    url: z.string().nullable(),
    license: z.string().nullable(),
    attribution: z.string().nullable(),
    termsUrl: z.string().nullable(),
  })
  .meta({ id: 'SourceCredit' });

export const Ref = z
  .object({ id: z.number().int(), number: z.number().int(), title: Titles })
  .meta({ id: 'Ref' });

export const Citation = z
  .object({
    book: z.string(),
    bookSlug: z.string().optional(),
    volume: z.number().int().optional(),
    section: z.string().optional(),
    chapter: z.string().optional(),
    page: z.number().int().optional(),
    hadithNo: z.number().int().optional(),
    url: z.string().optional(),
    text: z.string().describe('Formatted citation in the requested locale'),
  })
  .meta({ id: 'Citation' });

export const TranslationLabel = z
  .object({
    kind: z.enum(['published', 'community', 'machine_pending', 'machine_approved', 'rejected']),
    text: z.string().describe('Short badge text, e.g. "Machine translated · pending review"'),
  })
  .meta({ id: 'TranslationLabel' });

export const Translation = z
  .object({
    id: z.number().int(),
    lang: z.string(),
    text: z.string(),
    translator: z.string().nullable(),
    origin: z.enum(['published', 'machine', 'community']),
    reviewStatus: z.enum(['pending', 'approved', 'rejected']),
    label: TranslationLabel,
    source: z
      .object({ key: z.string(), name: z.string(), license: z.string().nullable() })
      .nullable(),
    reviewedBy: z
      .object({ name: z.string(), at: z.string() })
      .nullable()
      .describe('Reviewer credit for approved machine and community translations'),
  })
  .meta({ id: 'Translation' });

export const Grading = z
  .object({
    grader: z.string(),
    work: z.string().nullable(),
    gradeAr: z.string().nullable(),
    gradeEn: z.string().nullable(),
    gradeCode: z.enum(['sahih', 'muwaththaq', 'hasan', 'daif', 'majhul', 'mursal']).nullable(),
    reference: z.string().nullable(),
  })
  .meta({ id: 'Grading' });

export const Page = <T extends z.ZodType>(item: T) =>
  z.object({
    items: z.array(item),
    total: z.number().int(),
    limit: z.number().int(),
    offset: z.number().int(),
  });

export const IdParam = z.object({ id: z.coerce.number().int().positive() });

/** "ar,ur,en" → ['ar','ur','en']. */
export const LangList = z
  .string()
  .regex(/^[a-z]{2}(,[a-z]{2})*$/)
  .transform((s) => [...new Set(s.split(','))]);
