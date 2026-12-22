import { appName } from '@hl/shared';

// Placeholder home page. The real home screen is built in milestone 5.
export default function Home() {
  return (
    <main style={{ fontFamily: 'system-ui', padding: 32 }}>
      <h1>{appName()}</h1>
    </main>
  );
}
