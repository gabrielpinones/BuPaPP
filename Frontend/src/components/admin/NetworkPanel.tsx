import { listLines, listStops } from '@/services/admin';

import { Async, Empty, Row, Subtitle, useLoad } from './async';
import { LINE_STATUS } from './labels';

export default function NetworkPanel() {
  const lines = useLoad(listLines);
  const stops = useLoad(listStops);

  return (
    <>
      <Subtitle text="Líneas" />
      <Async state={lines}>
        {(items) =>
          items.length === 0 ? (
            <Empty text="No hay líneas registradas." />
          ) : (
            items.map((l) => (
              <Row
                key={l.id}
                title={l.name}
                lines={[
                  `Código ${l.code} · ${LINE_STATUS[l.status] ?? l.status}`,
                  ...(l.endpoints ? [`${l.endpoints.start.name} → ${l.endpoints.end.name}`] : []),
                  ...(l.statusReason ? [l.statusReason] : []),
                ]}
              />
            ))
          )
        }
      </Async>

      <Subtitle text="Paraderos" />
      <Async state={stops}>
        {(items) =>
          items.length === 0 ? (
            <Empty text="No hay paraderos registrados." />
          ) : (
            items.map((p) => (
              <Row
                key={p.id}
                title={`${p.code} · ${p.name}`}
                lines={[`${p.latitude.toFixed(4)}, ${p.longitude.toFixed(4)}`]}
              />
            ))
          )
        }
      </Async>
    </>
  );
}
