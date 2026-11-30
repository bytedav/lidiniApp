import ELK from 'elkjs/lib/elk.bundled.js';
import type { ElkExtendedEdge, ElkNode } from 'elkjs/lib/elk-api';
import type { FlowEdgeItem, FlowNodeItem } from '../../services/workspaceConfigService';
import { isCheckoutNode } from './flowHelpers';

export interface MeasuredNodeSize {
  width: number;
  height: number;
}

export const FLOW_START_NODE_WIDTH = 104;
export const FLOW_START_NODE_HEIGHT = 36;
export const FLOW_END_NODE_WIDTH = 196;
export const FLOW_END_NODE_HEIGHT = 36;
export const FLOW_STEP_NODE_WIDTH = 276;
export const FLOW_STEP_NODE_HEIGHT = 176;
export const FLOW_GREETING_NODE_HEIGHT = 82;
export const ORDER_CREATION_GAP_X = 89;
export const ORDER_CREATION_OFFSET_Y = 8;
export const ORDER_CREATION_NODE_WIDTH = 290;
export const ORDER_CREATION_NODE_HEIGHT = 330;

let elkSingleton: InstanceType<typeof ELK> | null = null;

function getElkInstance(): InstanceType<typeof ELK> {
  if (!elkSingleton) {
    elkSingleton = new ELK();
  }
  return elkSingleton;
}

export function getEstimatedNodeSize(
  node: Pick<FlowNodeItem, 'id' | 'kind'>,
  measuredSizes?: ReadonlyMap<string, MeasuredNodeSize>
): MeasuredNodeSize {
  const measured = measuredSizes?.get(node.id);
  if (
    measured &&
    Number.isFinite(measured.width) &&
    Number.isFinite(measured.height) &&
    measured.width > 0 &&
    measured.height > 0
  ) {
    return {
      width: Math.round(measured.width),
      height: Math.round(measured.height),
    };
  }

  if (node.kind === 'start') {
    return { width: FLOW_START_NODE_WIDTH, height: FLOW_START_NODE_HEIGHT };
  }
  if (node.kind === 'greeting') {
    return { width: FLOW_STEP_NODE_WIDTH, height: FLOW_GREETING_NODE_HEIGHT };
  }
  return { width: FLOW_STEP_NODE_WIDTH, height: FLOW_STEP_NODE_HEIGHT };
}

export function computeEndTerminalPosition(
  nodes: FlowNodeItem[],
  edges: FlowEdgeItem[]
): { x: number; y: number } {
  const nodeById = new Map(nodes.map((n) => [n.id, n]));
  const sourceNodes = edges
    .filter((e) => e.to === '__end__')
    .map((e) => nodeById.get(e.from))
    .filter((n): n is FlowNodeItem => Boolean(n));

  const anchorX =
    sourceNodes.length > 0
      ? Math.round(sourceNodes.reduce((sum, n) => sum + n.x, 0) / sourceNodes.length) + 25
      : 280;
  const anchorY =
    sourceNodes.length > 0 ? Math.max(...sourceNodes.map((n) => n.y)) + 230 : 720;

  return { x: anchorX, y: anchorY };
}

export async function computeElkFlowLayout(params: {
  nodes: FlowNodeItem[];
  edges: FlowEdgeItem[];
  measuredSizes?: ReadonlyMap<string, MeasuredNodeSize>;
}): Promise<FlowNodeItem[]> {
  const { nodes, edges, measuredSizes } = params;
  if (nodes.length === 0) return nodes;

  const hasEndTarget = edges.some((e) => e.to === '__end__');
  const validNodeIds = new Set(nodes.map((n) => n.id));
  if (hasEndTarget) {
    validNodeIds.add('__end__');
  }

  const children: ElkNode[] = nodes.map((node) => {
    const size = getEstimatedNodeSize(node, measuredSizes);
    const isStart = node.kind === 'start';
    const isCheckout = !isStart && isCheckoutNode(node);

    const layoutOptions: Record<string, string> = {};
    if (isStart) {
      layoutOptions['elk.layered.layering.layerConstraint'] = 'FIRST';
    }
    if (isCheckout) {
      const rightReserve = ORDER_CREATION_GAP_X + ORDER_CREATION_NODE_WIDTH;
      const bottomReserve = Math.max(0, ORDER_CREATION_NODE_HEIGHT - size.height);
      layoutOptions['elk.margins'] = `[top=0,left=0,bottom=${bottomReserve},right=${rightReserve}]`;
    }

    return {
      id: node.id,
      width: size.width,
      height: size.height,
      ...(Object.keys(layoutOptions).length > 0 ? { layoutOptions } : {}),
    };
  });

  if (hasEndTarget && !nodes.some((n) => n.id === '__end__')) {
    const endMeasured = measuredSizes?.get('__end__');
    children.push({
      id: '__end__',
      width:
        endMeasured && endMeasured.width > 0 ? Math.round(endMeasured.width) : FLOW_END_NODE_WIDTH,
      height:
        endMeasured && endMeasured.height > 0
          ? Math.round(endMeasured.height)
          : FLOW_END_NODE_HEIGHT,
      layoutOptions: {
        'elk.layered.layering.layerConstraint': 'LAST',
      },
    });
  }

  const elkEdges: ElkExtendedEdge[] = edges
    .filter(
      (e) =>
        e.from &&
        e.to &&
        e.from !== e.to &&
        validNodeIds.has(e.from) &&
        validNodeIds.has(e.to)
    )
    .map((e) => ({
      id: e.id,
      sources: [e.from],
      targets: [e.to],
    }));

  const graph: ElkNode = {
    id: 'root',
    layoutOptions: {
      'elk.algorithm': 'layered',
      'elk.direction': 'DOWN',
      'elk.layered.spacing.nodeNodeBetweenLayers': '110',
      'elk.spacing.nodeNode': '70',
      'elk.edgeRouting': 'ORTHOGONAL',
      'elk.layered.cycleBreaking.strategy': 'DEPTH_FIRST',
      'elk.layered.crossingMinimization.strategy': 'LAYER_SWEEP',
      'elk.layered.nodePlacement.strategy': 'NETWORK_SIMPLEX',
      'elk.separateConnectedComponents': 'true',
      'elk.padding': '[top=24,left=24,bottom=24,right=24]',
    },
    children,
    edges: elkEdges,
  };

  const laidOut = await getElkInstance().layout(graph);
  const posById = new Map<string, { x: number; y: number }>();

  for (const child of laidOut.children || []) {
    if (
      typeof child.x === 'number' &&
      typeof child.y === 'number' &&
      Number.isFinite(child.x) &&
      Number.isFinite(child.y)
    ) {
      posById.set(child.id, {
        x: Math.round(child.x),
        y: Math.round(child.y),
      });
    }
  }

  return nodes.map((node) => {
    const nextPos = posById.get(node.id);
    const nx = nextPos ? nextPos.x : node.x;
    const ny = nextPos ? nextPos.y : node.y;
    const size = getEstimatedNodeSize(node, measuredSizes);
    const isCheckout = node.kind !== 'start' && isCheckoutNode(node);

    return {
      ...node,
      x: nx,
      y: ny,
      ...(isCheckout
        ? {
            orderCreationPosition: {
              x: nx + size.width + ORDER_CREATION_GAP_X,
              y: ny + ORDER_CREATION_OFFSET_Y,
            },
          }
        : {}),
    };
  });
}

export function computeEdgeLabelOffsets(
  nodes: FlowNodeItem[],
  edges: FlowEdgeItem[],
  measuredSizes?: ReadonlyMap<string, MeasuredNodeSize>
): Map<string, number> {
  const offsets = new Map<string, number>();
  const nodeById = new Map(nodes.map((n) => [n.id, n]));
  const endAnchor = edges.some((e) => e.to === '__end__')
    ? computeEndTerminalPosition(nodes, edges)
    : null;

  interface EdgeMidpointEntry {
    id: string;
    midX: number;
    midY: number;
    sourceX: number;
    targetX: number;
  }

  const entries: EdgeMidpointEntry[] = [];

  for (const edge of edges) {
    if (edge.from === 'start') continue;
    const src = nodeById.get(edge.from);
    if (!src) continue;
    const srcSize = getEstimatedNodeSize(src, measuredSizes);
    const sourceX = src.x + srcSize.width / 2;
    const sourceY = src.y + srcSize.height;

    let targetX: number;
    let targetY: number;
    if (edge.to === '__end__' && endAnchor) {
      targetX = endAnchor.x + FLOW_END_NODE_WIDTH / 2;
      targetY = endAnchor.y;
    } else {
      const tgt = nodeById.get(edge.to);
      if (!tgt) continue;
      const tgtSize = getEstimatedNodeSize(tgt, measuredSizes);
      targetX = tgt.x + tgtSize.width / 2;
      targetY = tgt.y;
    }

    entries.push({
      id: edge.id,
      midX: (sourceX + targetX) / 2,
      midY: (sourceY + targetY) / 2,
      sourceX,
      targetX,
    });
  }

  entries.sort((a, b) => a.midY - b.midY || a.midX - b.midX || a.id.localeCompare(b.id));

  const clusters: EdgeMidpointEntry[][] = [];
  for (const entry of entries) {
    const matchedCluster = clusters.find((cluster) => {
      const anchor = cluster[0];
      return Math.abs(entry.midX - anchor.midX) <= 75 && Math.abs(entry.midY - anchor.midY) <= 30;
    });
    if (matchedCluster) {
      matchedCluster.push(entry);
    } else {
      clusters.push([entry]);
    }
  }

  const STEP_PX = 26;
  for (const cluster of clusters) {
    if (cluster.length <= 1) {
      offsets.set(cluster[0].id, 0);
      continue;
    }
    cluster.sort(
      (a, b) => a.sourceX - b.sourceX || a.targetX - b.targetX || a.id.localeCompare(b.id)
    );
    const half = (cluster.length - 1) / 2;
    cluster.forEach((item, idx) => {
      offsets.set(item.id, Math.round((idx - half) * STEP_PX));
    });
  }

  return offsets;
}
