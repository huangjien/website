import { useTitle } from "ahooks";
import { useTranslation } from "react-i18next";
import {
  freshness,
  modelPrices,
  priceStats,
  sortedPrices,
} from "../config/modelPrices";

const CAP_KEYS = {
  image: "prices.capImage",
  chat: "prices.capChat",
  tts: "prices.capTts",
  video: "prices.capVideo",
};

const UNIT_KEYS = {
  "per-image": "prices.unitPerImage",
  "per-1k-tokens": "prices.unitPer1kTokens",
  "per-minute": "prices.unitPerMinute",
  "per-1k-chars": "prices.unitPer1kChars",
};

const WEEKLY_KEYS = {
  unlimited: "prices.weeklyUnlimited",
  limited: "prices.weeklyLimited",
};

const ROLE_KEYS = {
  research: "prices.roleResearch",
  script: "prices.roleScript",
  storyboard: "prices.roleStoryboard",
  visual: "prices.roleVisual",
  motion: "prices.roleMotion",
  review: "prices.roleReview",
};

const FRESHNESS_KEYS = {
  ok: "prices.freshnessOk",
  warn: "prices.freshnessWarn",
  bad: "prices.freshnessBad",
};

const PRICE_PLAN_PROVIDERS = new Set(
  modelPrices.plans.filter((p) => p.window !== "-").map((p) => p.provider),
);

const Capability = ({ t, value }) => (
  <span className='hp-badge hp-cap'>{t(CAP_KEYS[value])}</span>
);

const Tier = ({ tier }) => (
  <span className={`hp-badge hp-tier-${tier}`}>T{tier}</span>
);

const Provider = ({ t, entry }) => {
  const plan =
    entry.plan && modelPrices.plans.find((p) => p.provider === entry.plan);
  return (
    <>
      {entry.plan && PRICE_PLAN_PROVIDERS.has(entry.plan) ? (
        <>
          {entry.provider}{" "}
          <span
            className='hp-chip'
            title={t("prices.planChipTitle", {
              window: plan.window,
              weekly: t(WEEKLY_KEYS[plan.weekly] ?? plan.weekly),
            })}
          >
            {t("prices.planChip")}
          </span>
        </>
      ) : (
        entry.provider
      )}
    </>
  );
};

const Price = ({ t, entry }) =>
  entry.pending ? (
    <span className='hp-pending'>{t("prices.pending")}</span>
  ) : (
    <>
      <b>${entry.price}</b>{" "}
      <span className='hp-unit'>{t(UNIT_KEYS[entry.unit] ?? "")}</span>
    </>
  );

const Verified = ({ t, entry }) => (
  <span className='hp-mono'>
    {entry.verified}{" "}
    <span
      className={`hp-dot hp-dot-${freshness(entry)}`}
      title={t(FRESHNESS_KEYS[freshness(entry)])}
    />
  </span>
);

/**
 * Reference page for the AI model price table, provider plan windows and
 * the llm.yaml role assignment. Data is a snapshot of
 * ai-video-factory/config/{model-prices,llm}.yaml kept in
 * src/config/modelPrices.js.
 * @returns {JSX.Element} The rendered model prices page.
 */
export default function ModelPrices() {
  const { t } = useTranslation();
  useTitle(t("prices.title"));

  return (
    <div className='hallmark-page'>
      <div className='hallmark-prices'>
        <h1>{t("prices.title")}</h1>
        <p className='hp-sub'>
          {t("prices.subtitle", { updated: modelPrices.updated })}
        </p>

        <ul className='hp-stats'>
          <li className='hp-stat'>
            <b>{priceStats.total}</b>
            <span>{t("prices.statEntries")}</span>
          </li>
          <li className='hp-stat'>
            <b>{priceStats.verified}</b>
            <span>{t("prices.statVerified")}</span>
          </li>
          <li className='hp-stat'>
            <b>{priceStats.pending}</b>
            <span>{t("prices.statPending")}</span>
          </li>
          <li className='hp-stat'>
            <b>{priceStats.stale}</b>
            <span>{t("prices.statStale")}</span>
          </li>
          <li className='hp-stat'>
            <b>${modelPrices.budget.monthlyUsd}</b>
            <span>{t("prices.statBudget")}</span>
          </li>
        </ul>

        <div className='hp-table-scroll'>
          <table>
            <thead>
              <tr>
                <th scope='col'>{t("prices.colCapability")}</th>
                <th scope='col'>{t("prices.colTier")}</th>
                <th scope='col'>{t("prices.colProvider")}</th>
                <th scope='col'>{t("prices.colModel")}</th>
                <th scope='col'>{t("prices.colPrice")}</th>
                <th scope='col'>{t("prices.colSource")}</th>
                <th scope='col'>{t("prices.colVerified")}</th>
                <th scope='col'>{t("prices.colNote")}</th>
              </tr>
            </thead>
            <tbody>
              {sortedPrices.map((entry) => (
                <tr key={`${entry.provider}/${entry.model}`}>
                  <td>
                    <Capability t={t} value={entry.capability} />
                  </td>
                  <td>
                    <Tier tier={entry.tier} />
                  </td>
                  <td>
                    <Provider t={t} entry={entry} />
                  </td>
                  <td className='hp-mono'>{entry.model}</td>
                  <td>
                    <Price t={t} entry={entry} />
                  </td>
                  <td>
                    <span className={`hp-src hp-src-${entry.source}`}>
                      {entry.source}
                    </span>
                  </td>
                  <td>
                    <Verified t={t} entry={entry} />
                  </td>
                  <td className='hp-note'>{entry.note}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        <p className='hp-legend'>{t("prices.legend")}</p>

        <h2>{t("prices.plansTitle")}</h2>
        <div className='hp-table-scroll'>
          <table>
            <thead>
              <tr>
                <th scope='col'>{t("prices.colProvider")}</th>
                <th scope='col'>{t("prices.colPlan")}</th>
                <th scope='col'>{t("prices.colWindow")}</th>
                <th scope='col'>{t("prices.colWeekly")}</th>
                <th scope='col'>{t("prices.colCovers")}</th>
                <th scope='col'>{t("prices.colQuota")}</th>
                <th scope='col'>{t("prices.colMeaning")}</th>
              </tr>
            </thead>
            <tbody>
              {modelPrices.plans.map((plan) => (
                <tr key={plan.provider}>
                  <td>
                    <b>{plan.provider}</b>
                  </td>
                  <td className='hp-mono'>{plan.plan}</td>
                  <td>{plan.window}</td>
                  <td>
                    <span
                      className={
                        plan.weekly === "limited"
                          ? "hp-pending"
                          : "hp-badge hp-chip"
                      }
                    >
                      {t(WEEKLY_KEYS[plan.weekly] ?? plan.weekly)}
                    </span>
                  </td>
                  <td>
                    {plan.covers.map((cap) => (
                      <span key={cap} className='hp-cap-badge'>
                        <Capability t={t} value={cap} />
                      </span>
                    ))}
                  </td>
                  <td className='hp-note'>{plan.quotaSource}</td>
                  <td className='hp-note'>{plan.note}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        <h2>{t("prices.rolesTitle")}</h2>
        <div className='hp-table-scroll'>
          <table>
            <thead>
              <tr>
                <th scope='col'>{t("prices.colRole")}</th>
                <th scope='col'>{t("prices.colPrimary")}</th>
                <th scope='col'>{t("prices.colFallback")}</th>
              </tr>
            </thead>
            <tbody>
              {Object.entries(modelPrices.llm.roles).map(([role, chain]) => (
                <tr key={role}>
                  <td>
                    {t(ROLE_KEYS[role])}{" "}
                    <span className='hp-mono hp-dim'>{role}</span>
                  </td>
                  <td>{chain.primary}</td>
                  <td>{chain.fallback}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
