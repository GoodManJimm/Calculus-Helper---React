/// 微積分幫手（React 版）主應用。
/// 對應 Flutter 版 main.dart 的 CalcHelperApp / HomeScreen。

import { useState } from 'react';
import { HelpSheet } from './components/HelpSheet';
import { Icon, type IconName } from './components/Icon';
import { PAGE_CONFIGS, SolverPage } from './components/SolverPage';

const TAB_ICONS: IconName[] = ['chart', 'integral', 'zoom', 'curve'];
const TAB_LABELS = ['微分', '積分', '極限', '隱函數'];

export default function App() {
  const [tab, setTab] = useState(0);
  const [helpOpen, setHelpOpen] = useState(false);

  return (
    <div className="app">
      <header className="app-bar">
        <h1>微積分幫手</h1>
        <button
          className="icon-btn light"
          title="使用說明"
          aria-label="使用說明"
          onClick={() => setHelpOpen(true)}
        >
          <Icon name="help" size={22} />
        </button>
      </header>

      <nav className="tab-bar" role="tablist">
        {PAGE_CONFIGS.map((cfg, i) => (
          <button
            key={cfg.key}
            role="tab"
            aria-selected={tab === i}
            className={'tab' + (tab === i ? ' active' : '')}
            onClick={() => setTab(i)}
          >
            <Icon name={TAB_ICONS[i]} size={20} />
            <span>{TAB_LABELS[i]}</span>
          </button>
        ))}
      </nav>

      <main className="page">
        {PAGE_CONFIGS.map((cfg, i) => (
          <div key={cfg.key} className="tab-panel" hidden={tab !== i} role="tabpanel">
            <SolverPage config={cfg} />
          </div>
        ))}
      </main>

      {helpOpen && <HelpSheet onClose={() => setHelpOpen(false)} />}
    </div>
  );
}
