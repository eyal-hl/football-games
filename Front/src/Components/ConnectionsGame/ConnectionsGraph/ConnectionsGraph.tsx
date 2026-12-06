import { useMemo, useRef, useState } from 'react';
import { ForceGraph2D } from 'react-force-graph';
import data from '../../../utils/teamsColors.json';
import { Graph, curvature } from '../connectionsGraph';
const teamColors: Record<string, string[]> = data;

const reuse = <T extends object>(cache: Map<string, object>, key: string, value: T): T => {
  if (!cache.has(key)) cache.set(key, { ...value });
  return cache.get(key) as T;
};

interface ConnectionsGraphProps {
  graph: Graph;
  render: boolean;
  freezeLayout: boolean;
  customColors: boolean;
  nodeRightClick: (node: string) => void;
}

const ConnectionsGraph = ({ graph, render, freezeLayout, customColors, nodeRightClick }: ConnectionsGraphProps) => {
  // Chat gpt magic and its curves wierd for some reason
  const drawLineWithColors = (
    canvas: HTMLCanvasElement,
    startPoint: { x: number; y: number },
    endPoint: { x: number; y: number },
    colors: string[],
    curvature: number
  ) => {
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    const numSegments = 50; // You can adjust this for smoother or more detailed lines
    let currentX = startPoint.x;
    let currentY = startPoint.y;

    for (let i = 0; i < numSegments; i++) {
      const t = i / numSegments;
      const invT = 1 - t;
      const midX = invT * startPoint.x + t * endPoint.x;
      const midY = invT * startPoint.y + t * endPoint.y;

      const controlX = midX + curvature * (endPoint.y - startPoint.y);
      const controlY = midY - curvature * (endPoint.x - startPoint.x);

      const x = invT * invT * startPoint.x + 2 * invT * t * controlX + t * t * endPoint.x;
      const y = invT * invT * startPoint.y + 2 * invT * t * controlY + t * t * endPoint.y;
      const color = colors[i % colors.length]; // Cycle through colors

      ctx.beginPath();
      ctx.moveTo(currentX, currentY);
      ctx.lineTo(x, y);
      ctx.strokeStyle = color;
      ctx.stroke();

      currentX = x;
      currentY = y;
    }
  };

  // Painting runs every frame, so these caches live in refs rather than state.
  const otherTeamsColors = useRef(new Map<string, string[]>());
  const images = useRef(new Map<string, HTMLImageElement>());
  const [selectedNode, setSelectedNode] = useState<string | null>(null);
  // react-force-graph stores layout (x, y, ...) on the objects it is given. Keep one copy per node and
  // link so existing Players stay where they are when someone new is added.
  const simObjects = useRef(new Map<string, object>());
  const graphData = useMemo(
    () => ({
      nodes: graph.nodes.map((n) => reuse(simObjects.current, `node:${n.id}`, n)),
      links: graph.links.map((l) => reuse(simObjects.current, `link:${l.source}-${l.target}-${l.timesMet}`, l)),
    }),
    [graph]
  );

  const getOtherTeamsColor = (teamName: string): string[] => {
    let color = otherTeamsColors.current.get(teamName);
    if (!color) {
      color = [
        '#' +
          Math.floor(Math.random() * 0xffffff)
            .toString(16)
            .padStart(6, '0'),
      ];
      otherTeamsColors.current.set(teamName, color);
    }
    return color;
  };

  const getImage = (src: string): HTMLImageElement => {
    let img = images.current.get(src);
    if (!img) {
      img = new Image();
      img.src = src;
      images.current.set(src, img);
    }
    return img;
  };

  return render ? (
    <ForceGraph2D
      graphData={graphData}
      width={1000}
      height={700}
      linkLabel={(link) => link.label + ' (' + link.years + ')'}
      linkAutoColorBy={(link) => link.label}
      linkCurvature={(link) => curvature(link.timesMet)}
      nodeCanvasObject={(node, ctx) => {
        const size = 5;

        const img = getImage(node.img_ref);
        if (!img.complete) return;
        ctx.drawImage(img, (node.x || 0) - size / 2, (node.y || 0) - size / 2, size, size);
      }}
      nodePointerAreaPaint={(node, color, ctx) => {
        const size = 5;
        ctx.fillStyle = color;
        ctx.fillRect((node.x || 0) - size / 2, (node.y || 0) - size / 2, size, size); // draw square as pointer trap
      }}
      nodeLabel={(node) => node.name + ' (' + (graph.degree.get(node.id) ?? 0) + ')'}
      onNodeClick={(node) => {
        if (selectedNode === node.id) {
          setSelectedNode(null);
          return;
        }
        setSelectedNode(node.id);
      }}
      onNodeRightClick={(node) => {
        nodeRightClick(node.id);
      }}
      linkVisibility={(link) => {
        const sourceNode = link.source as { id: string };
        const targetNode = link.target as { id: string };
        return !selectedNode || sourceNode.id === selectedNode || targetNode.id === selectedNode;
      }}
      cooldownTicks={freezeLayout ? 0 : Infinity}
      linkCanvasObject={
        customColors
          ? (link, ctx) => {
              const colors = teamColors[link.label] ?? getOtherTeamsColor(link.label);
              const sourceNode = link.source as { x?: number; y?: number };
              const targetNode = link.target as { x?: number; y?: number };

              drawLineWithColors(
                ctx.canvas,
                { x: sourceNode.x || 0, y: sourceNode.y || 0 },
                { x: targetNode.x || 0, y: targetNode.y || 0 },
                colors,
                curvature(link.timesMet)
              );
            }
          : undefined
      }
      onLinkClick={(link) => {
        navigator.clipboard.writeText(link.label);
      }}
    />
  ) : (
    <div style={{ width: '1000px', height: '700px' }}></div>
  );
};

export default ConnectionsGraph;
