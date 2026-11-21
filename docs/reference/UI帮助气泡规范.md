# UI 帮助气泡（HelpTooltip）规范

统一使用 `ui/src/components/HelpTooltip.tsx`，不要在 feature 页里复制本地实现或本地样式。

交互与几何以 [Aceternity Tooltip Card](https://ui.aceternity.com/components/tooltip-card) 为基准；**色彩、字体、内边距等外观可以按 workbench token 调整，其余行为保持一致**。

## 交互规则（与基准一致）

1. **跟随指针**：hover 触发器即打开，卡片以指针为锚点，向右下偏移 **12px**；在触发器内移动时卡片持续跟随指针。
2. **翻转与收敛**：右侧或下方剩余空间不足时，卡片翻到指针左侧或上方；任何情况下卡片距视口边缘不少于 **8px**，不会被裁出屏幕。
3. **弹性展开**：卡片高度从 `0` 到内容高度做 spring 动画（`stiffness: 200`、`damping: 20`），关闭时高度收回并淡出；不写页面局部的进出场动画。
4. **卡片尺寸**：`min-width: 15rem`（240px）；workbench 另加 `max-width: 320px` 与 `max-width: calc(100vw - 32px)`，长文本在卡内换行。
5. **不拦截指针**：卡片 `pointer-events: none`，不会挡住下方内容或造成 hover 抖动。
6. **触屏**：`touchstart` 在触点打开；`touchend` 后保留 2 秒再收起；仅 `hover: none` 设备支持点击切换，触摸结束 500ms 内的 click 不重复切换。
7. **键盘与读屏（workbench 增补）**：触发器 `role="img"`、`tabIndex={0}`、`aria-label="Help: {label}"`；focus 时卡片锚定在触发器旁打开（替代指针位置），Escape 与 blur 关闭，打开时触发器带 `aria-describedby` 指向 `role="tooltip"` 的卡片。
8. **Portal 渲染**：卡片以 `position: fixed` 渲染到 `document.body`。基准实现把卡片绝对定位在容器内，会被 `overflow: hidden` 裁切；workbench 保留同样的坐标行为，但用 portal 避免裁剪，因此含气泡的父容器**不再需要**为它改 `overflow: visible`。

## 内容规则

1. **简短优先**：能用 1 句说完的，不要写 2 句。
2. **长内容结构化**：内容超过两句、或包含多个要点时，用「加粗引导句 + 无序列表」两级呈现：
   - `strong` = 一句话结论（读者不深入也能带走的核心）；
   - `ul > li` = 支撑点（需要细节时再看）。
3. **口径一致**：同一概念（例如"描述性不确定性、非因果"、"FDR 控制"、"`insufficient_data` 不是无效果"）在所有页面使用同一表述，避免 UI 提示与教程文档打架。

## 结构规则

```tsx
<HelpTooltip label="可访问名称">短句，或 <><strong>引导句</strong><ul><li>要点</li><li>要点</li></ul></></HelpTooltip>
```

- `label` 是 aria-label（`Help: {label}`），必填；
- `align="center"` 用于卡片标题旁的触发器，让键盘打开时卡片以帮助图标为中心；`align="right"` 用于贴近右边缘的触发器（如工具栏按钮旁）；指针打开时位置只由指针决定，`align` 仅影响 focus 锚点；
- 触发器可以直接放在按钮、标题或工具栏中；不要写页面局部的字号、对齐或颜色覆盖。

## 样式规则

- 触发器统一 24×24px，图标 14px；
- 卡片：`rounded-md`、边框、阴影、`text-align: left`、`z-50`；颜色、字体、内边距使用 workbench token（`bg-surface`、`text-ink`、`border-separator-strong`、12px/1.5 正文）；
- 长内容排版：`strong` 块级加粗引导句 + `ul` 网格列表（项间距 5px、列表文字用 `--ink-muted`）；
- 动效由 `motion`（`motion/react`）驱动，不要改用 CSS 关键帧重做；`prefers-reduced-motion` 由全局样式兜底。

## 验收

- 新页面需要帮助说明时，直接使用 `HelpTooltip`；
- hover 时卡片跟随指针、越界翻转；键盘 focus 时卡片出现在触发器旁且 Escape 可关闭；
- 长文本先压缩为短句；确需展开时使用引导句 + 列表。
