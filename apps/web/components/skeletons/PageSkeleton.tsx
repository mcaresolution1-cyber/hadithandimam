/**
 * Placeholders shaped like the screen that is loading (a reader column, a grid of covers, a list
 * of rows, a tool card), shown at once by the route's loading.tsx while the page streams in.
 * Warm shimmer in the theme's own surface colours, never a spinner.
 */
type Kind = 'reader' | 'grid' | 'list' | 'tool' | 'today';

const Bar = ({ w, h = 14, r = 6 }: { w: string; h?: number; r?: number }) => (
  <span className="sk" style={{ width: w, height: h, borderRadius: r }} />
);

export function PageSkeleton({ kind }: { kind: Kind }) {
  return (
    <div className="hl-column sk-page" role="status" aria-busy="true" aria-label="Loading">
      {kind === 'today' ? (
        <>
          <Bar w="40%" h={14} />
          <Bar w="70%" h={30} />
          <div className="sk-card" style={{ height: 120 }} />
          <div className="sk-tiles">
            {[0, 1, 2, 3].map((i) => (
              <div key={i} className="sk-card" style={{ height: 76 }} />
            ))}
          </div>
          <div className="sk-card" style={{ height: 220 }} />
        </>
      ) : (
        <>
          <Bar w="55%" h={28} r={8} />
          {kind === 'reader' ? (
            [0, 1, 2].map((i) => (
              <div key={i} className="sk-card sk-stack">
                <Bar w="20%" />
                <Bar w="100%" h={20} />
                <Bar w="94%" h={20} />
                <Bar w="70%" h={20} />
                <Bar w="96%" />
                <Bar w="88%" />
              </div>
            ))
          ) : kind === 'grid' ? (
            <div className="sk-grid">
              {Array.from({ length: 8 }, (_, i) => (
                <div key={i} className="sk-stack">
                  <div className="sk-card sk-cover" />
                  <Bar w="80%" />
                  <Bar w="50%" h={12} />
                </div>
              ))}
            </div>
          ) : kind === 'tool' ? (
            <>
              <div className="sk-card" style={{ height: 200 }} />
              <div className="sk-card" style={{ height: 300 }} />
            </>
          ) : (
            <div className="sk-card sk-stack">
              {Array.from({ length: 8 }, (_, i) => (
                <div key={i} className="sk-row">
                  <Bar w={`${60 + ((i * 13) % 30)}%`} />
                </div>
              ))}
            </div>
          )}
        </>
      )}
    </div>
  );
}
