import { ButtonLink, EmptyState } from '@hl/ui';

// The locale is not available to not-found pages, so this shows all three languages briefly.
export default function NotFound() {
  return (
    <div className="hl-column">
      <EmptyState
        title="Not found · نہیں ملا · غير موجود"
        action={<ButtonLink href="/">Home</ButtonLink>}
      />
    </div>
  );
}
