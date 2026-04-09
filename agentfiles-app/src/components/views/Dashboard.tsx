import { createMemo, For, Show } from "solid-js";
import { UI_STRINGS } from "../../lib/strings";
import type { SkillItem } from "../../lib/types";
import { Icon } from "../ui/Icon";

interface DashboardProps {
  hasSkillkit: boolean;
  items: SkillItem[];
  onRefresh: () => void;
  onPruneStale?: () => void;
  onScanSessions?: () => void;
  onUpdateSkills?: () => void;
  refreshPending: boolean;
}

function sum(values: number[]): number {
  return values.reduce((total, value) => total + value, 0);
}

export function DashboardView(props: DashboardProps) {
  const summary = createMemo(() => {
    const items = props.items;
    const totalUses = sum(items.map((item) => item.usage?.uses ?? 0));
    const activeSkills = items.filter((item) => (item.usage?.uses ?? 0) > 0).length;
    const staleCount = items.filter((item) => item.usage?.isStale).length;
    const heavyCount = items.filter((item) => item.usage?.isHeavy).length;
    const typeCounts = new Map<string, number>();

    for (const item of items) {
      typeCounts.set(item.type, (typeCounts.get(item.type) ?? 0) + 1);
    }

    const mostUsed = [...items]
      .filter((item) => item.usage?.uses)
      .sort((left, right) => (right.usage?.uses ?? 0) - (left.usage?.uses ?? 0))
      .slice(0, 5);

    return {
      activeSkills,
      heavyCount,
      mostUsed,
      staleCount,
      totalInstalled: items.length,
      totalUses,
      typeCounts: Array.from(typeCounts.entries()).sort(([, left], [, right]) => right - left),
    };
  });

  return (
    <section class="af-view-panel af-dashboard-view">
      <div class="af-view-header">
        <div>
          <p class="af-view-eyebrow">{UI_STRINGS.sidebar.dashboard}</p>
          <h2>{UI_STRINGS.dashboard.title}</h2>
          <p>{UI_STRINGS.dashboard.subtitle}</p>
        </div>
        <div class="af-view-actions">
          <button type="button" onClick={props.onRefresh} disabled={props.refreshPending}>
            {props.refreshPending ? UI_STRINGS.app.refreshBusy : UI_STRINGS.app.refresh}
          </button>
          <Show when={props.hasSkillkit}>
            <button
              type="button"
              class="secondary-button"
              onClick={() => props.onUpdateSkills?.()}
            >
              {UI_STRINGS.dashboard.updateSkills}
            </button>
            <button
              type="button"
              class="secondary-button"
              onClick={() => props.onScanSessions?.()}
            >
              {UI_STRINGS.dashboard.scanSessions}
            </button>
            <Show when={summary().staleCount > 0}>
              <button
                type="button"
                class="secondary-button"
                onClick={() => props.onPruneStale?.()}
              >
                {UI_STRINGS.dashboard.pruneStale}
              </button>
            </Show>
          </Show>
        </div>
      </div>

      <Show
        when={props.hasSkillkit}
        fallback={
          <div class="af-empty-panel">
            <Icon name="chart-bar" size={26} />
            <h3>{UI_STRINGS.dashboard.noSkillkitTitle}</h3>
            <p>{UI_STRINGS.dashboard.noSkillkitCopy}</p>
          </div>
        }
      >
        <div class="af-stat-grid">
          <article class="af-stat-card">
            <span>Installed</span>
            <strong>{summary().totalInstalled}</strong>
          </article>
          <article class="af-stat-card">
            <span>Active</span>
            <strong>{summary().activeSkills}</strong>
          </article>
          <article class="af-stat-card">
            <span>Total uses</span>
            <strong>{summary().totalUses}</strong>
          </article>
          <article class="af-stat-card">
            <span>Stale</span>
            <strong>{summary().staleCount}</strong>
          </article>
        </div>

        <div class="af-insight-grid">
          <article class="af-insight-card">
            <h3>Most used</h3>
            <Show
              when={summary().mostUsed.length > 0}
              fallback={<p class="af-muted-copy">No usage data yet.</p>}
            >
              <ul class="af-simple-list">
                <For each={summary().mostUsed}>
                  {(item) => (
                    <li>
                      <span>{item.name}</span>
                      <strong>{item.usage?.uses ?? 0}</strong>
                    </li>
                  )}
                </For>
              </ul>
            </Show>
          </article>

          <article class="af-insight-card">
            <h3>Catalog shape</h3>
            <ul class="af-simple-list">
              <For each={summary().typeCounts}>
                {([type, count]) => (
                  <li>
                    <span>{type}</span>
                    <strong>{count}</strong>
                  </li>
                )}
              </For>
            </ul>
          </article>

          <article class="af-insight-card">
            <h3>Risk flags</h3>
            <ul class="af-simple-list">
              <li>
                <span>Heavy prompts</span>
                <strong>{summary().heavyCount}</strong>
              </li>
              <li>
                <span>Stale prompts</span>
                <strong>{summary().staleCount}</strong>
              </li>
              <li>
                <span>Favorite skills</span>
                <strong>{props.items.filter((item) => item.isFavorite).length}</strong>
              </li>
            </ul>
          </article>
        </div>
      </Show>
    </section>
  );
}
