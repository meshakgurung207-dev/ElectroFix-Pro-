import React from 'react';
import {
  Eye,
  EyeOff,
  Lock,
  RotateCcw,
  SlidersHorizontal,
  X,
} from 'lucide-react';
import { CustomMenu, MenuVisibilityMode, ShopSettings } from '../types';
import {
  DEFAULT_MENU_VISIBILITY,
  MENU_ROLE_OPTIONS,
  STANDARD_MENU_META,
  StandardMenuId,
  VISIBILITY_OPTIONS,
  getCalendarVisibility,
  getInventoryImportVisibility,
  getMenuVisibility,
} from '../utils/menuVisibility';

interface MenuVisibilityModalProps {
  open: boolean;
  onClose: () => void;
  settings: ShopSettings;
  customMenus: CustomMenu[];
  onUpdateSettings: (patch: Partial<ShopSettings>, auditNote?: string) => void;
  onToggleCustomMenuVisibility: (menuId: string, visibleTo: 'all' | 'owner_only') => void;
  onToast: (message: string) => void;
}

export const MenuVisibilityModal: React.FC<MenuVisibilityModalProps> = ({
  open,
  onClose,
  settings,
  customMenus,
  onUpdateSettings,
  onToggleCustomMenuVisibility,
  onToast,
}) => {
  if (!open) return null;

  const importVisibility = getInventoryImportVisibility(settings);
  const calendarVisibility = getCalendarVisibility(settings);
  const allCount = STANDARD_MENU_META.filter(
    (m) => getMenuVisibility(settings, m.id) === 'all'
  ).length;
  const adminOnlyCount = STANDARD_MENU_META.length - allCount;

  const setMenuMode = (
    menuId: StandardMenuId,
    mode: 'all' | 'owner_only',
    label: string
  ) => {
    const modeLabel =
      MENU_ROLE_OPTIONS.find((o) => o.value === mode)?.label ?? mode;
    const nextMap: Partial<Record<StandardMenuId, MenuVisibilityMode>> = {
      ...(settings.menuVisibility || {}),
      [menuId]: mode,
    };
    onUpdateSettings(
      { menuVisibility: nextMap },
      `Menu "${label}" visibility set to ${modeLabel}`
    );
    onToast(`${label} set to ${modeLabel}.`);
  };

  const resetDefaults = () => {
    onUpdateSettings(
      {
        menuVisibility: { ...DEFAULT_MENU_VISIBILITY },
        dashboardWeeklyChartVisibility: 'all',
        calendarVisibility: 'all',
        inventoryImportVisibility: 'owner_only',
      },
      'Reset all menu, calendar & CSV import visibility to defaults'
    );
    onToast('Menu visibility reset to defaults.');
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 backdrop-blur-[2px] p-4"
      role="dialog"
      aria-modal="true"
      aria-label="Menu Visibility"
    >
      <div className="w-full max-w-2xl max-h-[90vh] bg-white border border-slate-200 rounded-xl shadow-2xl flex flex-col overflow-hidden">
        {/* Header */}
        <div className="flex items-start justify-between gap-3 px-6 py-4 border-b border-slate-200 shrink-0">
          <div className="flex items-start gap-3">
            <div className="w-9 h-9 rounded-lg bg-blue-50 text-blue-700 flex items-center justify-center shrink-0">
              <SlidersHorizontal className="w-4 h-4" />
            </div>
            <div>
              <h2 className="text-base font-semibold text-slate-900">
                Menu Visibility (Admin Control)
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Choose which menus appear for <strong>All Users</strong> or <strong>Admin Only</strong>.
                <span className="ml-1.5 font-semibold text-emerald-700">
                  {allCount} All Users
                </span>
                <span className="mx-1 text-slate-300">·</span>
                <span className="font-semibold text-amber-700">
                  {adminOnlyCount} Admin Only
                </span>
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 text-slate-400 hover:text-slate-700 hover:bg-slate-100 rounded-lg"
            aria-label="Close"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto divide-y divide-slate-100">
          {STANDARD_MENU_META.map((menu) => {
            const currentMode = getMenuVisibility(settings, menu.id);
            return (
              <div
                key={menu.id}
                className="px-6 py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 hover:bg-slate-50/70 transition-colors"
              >
                <div className="min-w-0">
                  <div className="flex items-center gap-2">
                    <span className="text-sm font-semibold text-slate-900">
                      {menu.label}
                    </span>
                    <span
                      className={`inline-flex items-center gap-1 px-2 py-0.5 rounded text-[10px] font-semibold ${
                        currentMode === 'all'
                          ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                          : 'bg-amber-50 text-amber-700 border border-amber-200'
                      }`}
                    >
                      {currentMode === 'all' ? (
                        <>
                          <Eye className="w-2.5 h-2.5" />
                          All Users
                        </>
                      ) : (
                        <>
                          <Lock className="w-2.5 h-2.5" />
                          Admin Only
                        </>
                      )}
                    </span>
                  </div>
                  <div className="text-xs text-slate-500 mt-0.5">
                    {menu.description}
                  </div>
                </div>

                <div className="inline-flex items-center p-0.5 bg-slate-100 border border-slate-200 rounded-lg shrink-0 self-start sm:self-center">
                  {MENU_ROLE_OPTIONS.map((opt) => {
                    const active = currentMode === opt.value;
                    return (
                      <button
                        key={opt.value}
                        type="button"
                        onClick={() => setMenuMode(menu.id, opt.value, menu.label)}
                        className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                          active
                            ? opt.value === 'all'
                              ? 'bg-emerald-600 text-white shadow-xs font-semibold'
                              : 'bg-amber-600 text-white shadow-xs font-semibold'
                            : 'text-slate-600 hover:text-slate-900'
                        }`}
                      >
                        {opt.value === 'all' ? (
                          <Eye className="w-3 h-3" />
                        ) : (
                          <Lock className="w-3 h-3" />
                        )}
                        {opt.label}
                      </button>
                    );
                  })}
                </div>
              </div>
            );
          })}

          {/* Inventory CSV Import Action */}
          <div className="px-6 py-3.5 bg-slate-50/50 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <span className="text-sm font-semibold text-slate-900">
                  CSV Import (Inventory &amp; Stock)
                </span>
                <span
                  className={`inline-flex items-center gap-1 px-2 py-0.5 rounded text-[10px] font-semibold ${
                    importVisibility === 'all'
                      ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                      : 'bg-amber-50 text-amber-700 border border-amber-200'
                  }`}
                >
                  {importVisibility === 'all' ? 'All Users' : 'Admin Only'}
                </span>
              </div>
              <div className="text-xs text-slate-500 mt-0.5">
                Controls who sees the Import CSV button inside Inventory &amp; Stock.
              </div>
            </div>
            <div className="inline-flex items-center p-0.5 bg-slate-100 border border-slate-200 rounded-lg shrink-0 self-start sm:self-center">
              {MENU_ROLE_OPTIONS.map((opt) => {
                const active = importVisibility === opt.value;
                return (
                  <button
                    key={opt.value}
                    type="button"
                    onClick={() => {
                      onUpdateSettings(
                        { inventoryImportVisibility: opt.value },
                        `Inventory CSV Import visibility set to ${opt.label}`
                      );
                      onToast(`Inventory CSV Import set to ${opt.label}.`);
                    }}
                    className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                      active
                        ? opt.value === 'all'
                          ? 'bg-emerald-600 text-white shadow-xs font-semibold'
                          : 'bg-amber-600 text-white shadow-xs font-semibold'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    {opt.value === 'all' ? (
                      <Eye className="w-3 h-3" />
                    ) : (
                      <Lock className="w-3 h-3" />
                    )}
                    {opt.label}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Calendar Visibility (Admin Only) */}
          <div className="px-6 py-3.5 bg-slate-50/50 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <span className="text-sm font-semibold text-slate-900">
                  Nepali &amp; English Calendar (BS/AD)
                </span>
                <span
                  className={`inline-flex items-center gap-1 px-2 py-0.5 rounded text-[10px] font-semibold ${
                    calendarVisibility === 'all'
                      ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                      : calendarVisibility === 'owner_only'
                      ? 'bg-amber-50 text-amber-700 border border-amber-200'
                      : 'bg-slate-200 text-slate-700 border border-slate-300'
                  }`}
                >
                  {calendarVisibility === 'all'
                    ? 'All Users'
                    : calendarVisibility === 'owner_only'
                    ? 'Admin Only'
                    : 'Hidden'}
                </span>
              </div>
              <div className="text-xs text-slate-500 mt-0.5">
                Only Admin can show or hide the calendar in POS &amp; Live Sales.
              </div>
            </div>
            <div className="inline-flex items-center p-0.5 bg-slate-100 border border-slate-200 rounded-lg shrink-0 self-start sm:self-center">
              {VISIBILITY_OPTIONS.map((opt) => {
                const active = calendarVisibility === opt.value;
                return (
                  <button
                    key={opt.value}
                    type="button"
                    onClick={() => {
                      onUpdateSettings(
                        { calendarVisibility: opt.value },
                        `Calendar visibility set to ${opt.label}`
                      );
                      onToast(`Calendar set to ${opt.label}.`);
                    }}
                    className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                      active
                        ? opt.value === 'all'
                          ? 'bg-emerald-600 text-white shadow-xs font-semibold'
                          : opt.value === 'owner_only'
                          ? 'bg-amber-600 text-white shadow-xs font-semibold'
                          : 'bg-slate-800 text-white shadow-xs font-semibold'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    {opt.value === 'all' && <Eye className="w-3 h-3" />}
                    {opt.value === 'owner_only' && <Lock className="w-3 h-3" />}
                    {opt.value === 'hidden' && <EyeOff className="w-3 h-3" />}
                    {opt.label}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Custom Menus */}
          {customMenus.length > 0 && (
            <div className="px-6 py-2 bg-slate-50 border-t border-slate-200 text-[11px] font-semibold uppercase tracking-wider text-slate-500">
              Custom Menus
            </div>
          )}
          {customMenus.map((m) => (
            <div
              key={m.id}
              className="px-6 py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 hover:bg-slate-50/70 transition-colors"
            >
              <div className="min-w-0">
                <div className="flex items-center gap-2">
                  <span className="text-sm font-semibold text-slate-900 truncate">
                    {m.label}
                  </span>
                  <span
                    className={`inline-flex items-center gap-1 px-2 py-0.5 rounded text-[10px] font-semibold ${
                      m.visibleTo === 'all'
                        ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                        : 'bg-amber-50 text-amber-700 border border-amber-200'
                    }`}
                  >
                    {m.visibleTo === 'all' ? 'All Users' : 'Admin Only'}
                  </span>
                </div>
                <div className="text-xs text-slate-500 mt-0.5">
                  {m.type === 'custom_page'
                    ? 'Custom Page'
                    : m.type === 'external_link'
                    ? 'Web Link'
                    : 'Shortcut'}
                </div>
              </div>
              <div className="inline-flex items-center p-0.5 bg-slate-100 border border-slate-200 rounded-lg shrink-0 self-start sm:self-center">
                {MENU_ROLE_OPTIONS.map((opt) => {
                  const active = m.visibleTo === opt.value;
                  return (
                    <button
                      key={opt.value}
                      type="button"
                      onClick={() => onToggleCustomMenuVisibility(m.id, opt.value)}
                      className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                        active
                          ? opt.value === 'all'
                            ? 'bg-emerald-600 text-white shadow-xs font-semibold'
                            : 'bg-amber-600 text-white shadow-xs font-semibold'
                          : 'text-slate-600 hover:text-slate-900'
                      }`}
                    >
                      {opt.value === 'all' ? (
                        <Eye className="w-3 h-3" />
                      ) : (
                        <Lock className="w-3 h-3" />
                      )}
                      {opt.label}
                    </button>
                  );
                })}
              </div>
            </div>
          ))}
        </div>

        {/* Footer */}
        <div className="flex flex-wrap items-center justify-between gap-2 px-6 py-3.5 border-t border-slate-200 bg-slate-50/70 shrink-0">
          <button
            type="button"
            onClick={resetDefaults}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg transition-colors"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            Reset Defaults
          </button>
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-1.5 text-xs font-semibold text-white bg-blue-700 hover:bg-blue-800 rounded-lg transition-colors"
          >
            Done
          </button>
        </div>
      </div>
    </div>
  );
};
