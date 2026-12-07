import { useEffect, useMemo, useRef, useState } from 'react';
import ForceGraph2D, { ForceGraphMethods, LinkObject, NodeObject } from 'react-force-graph-2d';
import { teamColor } from '../../data/teamColor';
import { Graph, GraphLink, GraphNode, curvature } from './connectionsGraph';

const escape = (s: string) =>
  s.replace(/[&<>"']/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[ch]!);

/** The force layout swaps a link's ids for its node objects once it runs. */
const endId = (end: unknown): string => (typeof end === 'object' && end ? (end as GraphNode).id : String(end));

type Node = NodeObject<GraphNode>;
type Link = LinkObject<GraphNode, GraphLink>;

// react-force-graph keeps layout (x, y, ...) on the objects it is given, so keep one object per node
// and link: Players already on the page stay put when someone new is added.
const reuse = <T extends object>(cache: Map<string, object>, key: string, value: T): T => {
  if (!cache.has(key)) cache.set(key, { ...value });
  return cache.get(key) as T;
};

interface GraphCanvasProps {
  graph: Graph;
  selectedId: string | null;
  onSelect: (id: string | null) => void;
}

const NODE_R = 16;

const GraphCanvas = ({ graph, selectedId, onSelect }: GraphCanvasProps) => {
  const box = useRef<HTMLDivElement>(null);
  const fg = useRef<ForceGraphMethods<Node, Link>>();
  const [size, setSize] = useState({ width: 600, height: 480 });
  const images = useRef(new Map<string, HTMLImageElement>());
  const sim = useRef(new Map<string, object>());

  useEffect(() => {
    const el = box.current;
    if (!el) return;
    const ro = new ResizeObserver(([entry]) =>
      setSize({ width: entry.contentRect.width, height: entry.contentRect.height })
    );
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const data = useMemo(
    () => ({
      nodes: graph.nodes.map((n) => reuse(sim.current, `node:${n.id}`, n)),
      links: graph.links.map((l) => reuse(sim.current, `link:${l.source}-${l.target}-${l.timesMet}`, l)),
    }),
    [graph]
  );

  useEffect(() => {
    fg.current?.d3Force('link')?.distance(110);
    fg.current?.d3Force('charge')?.strength(-260);
  }, []);

  const image = (node: Node) => {
    let img = images.current.get(node.id);
    if (!img) {
      img = new Image();
      img.src = node.img_ref;
      images.current.set(node.id, img);
    }
    return img;
  };

  const drawNode = (node: Node, ctx: CanvasRenderingContext2D, scale: number) => {
    const x = node.x ?? 0;
    const y = node.y ?? 0;
    const selected = node.id === selectedId;
    ctx.save();
    ctx.beginPath();
    ctx.arc(x, y, NODE_R + 3, 0, 2 * Math.PI);
    ctx.fillStyle = selected ? '#E8B931' : '#F4F6F1';
    ctx.fill();
    ctx.beginPath();
    ctx.arc(x, y, NODE_R, 0, 2 * Math.PI);
    ctx.clip();
    ctx.fillStyle = '#C9D6CD';
    ctx.fillRect(x - NODE_R, y - NODE_R, NODE_R * 2, NODE_R * 2);
    const img = image(node);
    if (img.complete && img.naturalWidth) {
      const h = (img.naturalHeight / img.naturalWidth) * NODE_R * 2;
      ctx.drawImage(img, x - NODE_R, y - NODE_R, NODE_R * 2, h);
    }
    ctx.restore();

    const fontSize = Math.max(11 / scale, 4);
    ctx.font = `800 ${fontSize}px "Archivo Variable", sans-serif`;
    // Canvas has no font-stretch shorthand in all browsers; fontStretch is set where supported.
    (ctx as CanvasRenderingContext2D & { fontStretch?: string }).fontStretch = 'condensed';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'top';
    const label = node.name;
    const w = ctx.measureText(label).width;
    ctx.fillStyle = 'rgba(11, 61, 41, 0.85)';
    ctx.fillRect(x - w / 2 - 3, y + NODE_R + 5, w + 6, fontSize + 4);
    ctx.fillStyle = '#F4F6F1';
    ctx.fillText(label, x, y + NODE_R + 7);
  };

  return (
    <div ref={box} style={{ position: 'absolute', inset: 0 }}>
      <ForceGraph2D<GraphNode, GraphLink>
        ref={fg}
        width={size.width}
        height={size.height}
        graphData={data}
        backgroundColor="rgba(0,0,0,0)"
        nodeRelSize={NODE_R / 4}
        nodeVal={16}
        nodeLabel={(n) => escape(n.name)}
        nodeCanvasObject={drawNode}
        nodePointerAreaPaint={(node, color, ctx) => {
          ctx.fillStyle = color;
          ctx.beginPath();
          ctx.arc(node.x ?? 0, node.y ?? 0, NODE_R + 3, 0, 2 * Math.PI);
          ctx.fill();
        }}
        linkColor={(l) => teamColor(l.label)}
        linkWidth={(l) => (selectedId && (endId(l.source) === selectedId || endId(l.target) === selectedId) ? 3.5 : 2)}
        linkCurvature={(l) => curvature(l.timesMet)}
        linkLabel={(l) => `${escape(l.label)}, ${escape(l.years)}`}
        onNodeClick={(n) => onSelect(n.id)}
        onBackgroundClick={() => onSelect(null)}
        cooldownTicks={120}
      />
    </div>
  );
};

export default GraphCanvas;
