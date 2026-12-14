---
name: Todo by AI
description: A calm personal task app built through AI-prompted code iteration.
colors:
  app-canvas: "oklch(96.8% 0.009 247)"
  surface: "oklch(99.2% 0.004 247)"
  text-strong: "oklch(18.2% 0.03 255)"
  text: "oklch(27.9% 0.036 257)"
  text-muted: "oklch(50% 0.036 257)"
  border: "oklch(84.7% 0.023 251)"
  control-border: "oklch(62% 0.023 251)"
  border-soft: "oklch(91.6% 0.015 251)"
  accent: "oklch(52% 0.102 183)"
  accent-hover: "oklch(48.6% 0.096 183)"
  accent-soft: "oklch(97.5% 0.025 181)"
  danger-text: "oklch(50.5% 0.185 16)"
  danger-soft: "oklch(97.1% 0.014 17)"
  danger-border: "oklch(82.4% 0.089 18)"
typography:
  headline:
    fontFamily: "ui-sans-serif, system-ui, -apple-system, BlinkMacSystemFont, Segoe UI, sans-serif"
    fontSize: "1.875rem"
    fontWeight: 700
    lineHeight: 1.25
    letterSpacing: "normal"
  title:
    fontFamily: "ui-sans-serif, system-ui, -apple-system, BlinkMacSystemFont, Segoe UI, sans-serif"
    fontSize: "1.125rem"
    fontWeight: 700
    lineHeight: 1.5555555556
    letterSpacing: "normal"
  body:
    fontFamily: "ui-sans-serif, system-ui, -apple-system, BlinkMacSystemFont, Segoe UI, sans-serif"
    fontSize: "1rem"
    fontWeight: 400
    lineHeight: 1.5
    letterSpacing: "normal"
  label:
    fontFamily: "ui-sans-serif, system-ui, -apple-system, BlinkMacSystemFont, Segoe UI, sans-serif"
    fontSize: "0.75rem"
    fontWeight: 700
    lineHeight: 1.33
    letterSpacing: "normal"
rounded:
  md: "6px"
  lg: "8px"
  full: "9999px"
spacing:
  xs: "6px"
  sm: "8px"
  md: "12px"
  lg: "16px"
  xl: "24px"
  page-sm: "16px"
  page-md: "32px"
components:
  button-primary:
    backgroundColor: "{colors.accent}"
    textColor: "{colors.surface}"
    rounded: "{rounded.md}"
    padding: "0 12px"
    height: "44px"
  button-secondary:
    backgroundColor: "{colors.surface}"
    textColor: "{colors.text}"
    rounded: "{rounded.md}"
    padding: "0 12px"
    height: "44px"
  field:
    backgroundColor: "{colors.surface}"
    textColor: "{colors.text}"
    rounded: "{rounded.md}"
    padding: "0 12px"
    height: "44px"
  task-row:
    backgroundColor: "{colors.surface}"
    textColor: "{colors.text}"
    rounded: "{rounded.lg}"
    padding: "12px"
---

# Design System: Todo by AI

## Overview

**Creative North Star: "The Prompt Bench"**

Todo by AI is a personal workbench: plain enough to trust, structured enough to keep momentum, and visibly shaped by iteration. The interface should feel like a useful surface beside the code editor, not a productivity command center. It keeps the task list in front and lets controls sit close to the work they affect.

The system is restrained by default. It uses familiar product UI patterns, compact but not crowded spacing, native-feeling typography, and one teal accent for action and state. The product can acknowledge its AI-built nature through clarity, editability, and calm defaults; it must not chase novelty UI.

**Key Characteristics:**

- Personal, practical, and legible.
- Light canvas with white working surfaces.
- One accent color reserved for action, selection, and positive state.
- Standard controls that feel easy to extend through future prompts.
- No dense power-user behavior unless the task itself genuinely requires it.

## Colors

The palette is a restrained slate work surface with a single teal signal color and rose reserved for overdue or destructive context.

### Primary

- **Prompt Teal**: Primary actions, selected navigation, selected filters, focus outlines, completed check buttons, and "Due Today" state. Its job is to mark agency, not decorate the page.
- **Prompt Teal Hover**: Hover state for primary actions and completed check buttons.
- **Teal Whisper**: Soft positive state background for due-today badges and active check hover.

### Neutral

- **Workbench Canvas**: Page background. Use it behind the app shell so white task rows read as working surfaces.
- **Paper Surface**: Task rows, dialogs, fields, and buttons at rest.
- **Ink Strong**: Page titles, section titles, and task titles.
- **Ink**: Default readable text.
- **Quiet Ink**: Brand label, metadata, helper copy, empty states, and counts.
- **Rule Line**: Decorative borders on task rows, dialogs, and section dividers.
- **Control Rule Line**: Essential control boundaries on buttons, checkboxes, and fields. Keep at least 3:1 contrast against the adjacent surface.
- **Soft Rule Line**: Skeleton borders and lower-emphasis placeholders.

### Tertiary

- **Overdue Rose**: Past-due text and destructive or failure messaging.
- **Rose Wash**: Past-due row background and badge fill.

### Named Rules

**The One Signal Rule.** Teal is reserved for primary action, current selection, focus, and positive state. Do not use it as ambient decoration.

**The White Work Surface Rule.** Task rows and forms stay on Paper Surface. The list must remain the most readable element on the page.

## Typography

**Display Font:** System sans stack with platform-native fallback.
**Body Font:** System sans stack with platform-native fallback.
**Label/Mono Font:** No separate label or mono family.

**Character:** The type is native, direct, and quiet. Weight does the hierarchy work; no display face, negative tracking, or decorative type belongs in this product UI.

### Hierarchy

- **Headline** (700, 1.875rem, 1.25). Route titles for Manage Collections, Tasks, and Archive.
- **Title** (700, 1.125rem, 1.556): Section headings and dialog headings.
- **Row title** (600, 1rem, normal). Task titles and Collection names inside rows.
- **Body** (400, 1rem, 1.5): Task notes, due dates, empty states, and general UI text. Prose should stay near 65-75ch when it grows.
- **Label** (700, 0.75rem, 1.33): Form labels, control labels, metadata labels, and the small "Todo by AI" brand mark.

### Named Rules

**The Native Tool Rule.** Use one system sans family everywhere. Do not introduce display fonts into labels, buttons, task rows, or data.

## Layout

Manage Collections, Tasks, and Archive share a centered container up to 1152px wide, with 16px page padding below 768px and 32px from 768px. The splash uses a 1024px container with 24px padding below 768px and 40px above it.

Task controls form a single column below 640px, two columns from 640px, and a horizontal row from 1024px. The native sort control fills its track on small screens and is 216px wide from 640px. Its overall height is 46px, including its border.

Task rows use a 44px state-control column and a flexible content column. Actions sit below the content below 768px and move to a trailing column at larger widths. Long titles wrap within the content column. Dialogs use 16px viewport padding and scroll when their content exceeds the available height.

## Elevation & Depth

Keep Task and Collection rows flat. Use shadows for modal dialogs, the enhanced native select picker, and floating toasts.

### Shadow Vocabulary

- **Dialog Lift**. Use `shadow-xl` for dialogs against a dimmed slate backdrop, including the Members dialog. The enhanced native select picker uses a smaller offset shadow.
- **Toast shadow**. Use `shadow-md` to distinguish a floating toast from the page beneath it.

### Named Rules

**The Flat Until Interrupted Rule.** Surfaces are flat at rest. A shadow marks a floating control, dialog, or notification.

## Shapes

Buttons and fields use the medium radius. Task rows, Collection rows, dialogs, and toasts use the large radius. Status badges use the full radius. Essential control boundaries use Control Rule Line. Decorative row dividers use Rule Line.

## Components

### Buttons

- **Shape:** Gently squared product corners (6px radius).
- **Primary:** Prompt Teal background with Paper Surface text, 44px minimum height, 12px horizontal padding, 1px border in the same teal.
- **Hover / Focus:** Primary hover shifts to Prompt Teal Hover. Focus uses a visible 2px teal hover outline with 2px offset and a soft teal outer ring.
- **Secondary / Icon:** Paper Surface background, Control Rule Line border, Ink text. Hover moves to the Workbench Canvas tone. Icon buttons are fixed 44px squares.

### Chips

- **Style:** Badges use full-pill corners, 1px borders, soft state backgrounds, 8px horizontal padding, and bold 0.75rem text.
- **State:** Due Today uses teal. Past Due uses rose. Do not add additional badge colors without a real task-state distinction.

### Cards / Containers

- **Corner Style:** Task rows and dialogs use 8px radius.
- **Background:** Task rows use Paper Surface. Past-due rows may use Rose Wash.
- **Shadow Strategy:** Task rows do not use shadows. Dialogs use Dialog Lift.
- **Border:** Task rows, dialogs, and skeleton rows use Rule Line borders.
- **Internal Padding:** Task rows use 12px. Dialog content uses 16px.

### Inputs / Fields

- **Style:** Paper Surface fill, Control Rule Line border, Ink text, 6px radius, 44px minimum height, 12px horizontal padding.
- **Focus:** 2px Prompt Teal Hover outline with 2px offset and a soft teal outer ring. Do not rely on border color alone.
- **Required fields:** Title has a persistent required label, native required semantics, and an inline validation message.
- **Due Date:** Keep the native date picker in Add Task and Edit Task. The empty and populated field should match Title's 44px height and fit its grid column, including padding and borders. On narrow screens, align both edges with Title and Note.
- **Placeholder:** Use Quiet Ink at full opacity, keeping at least 4.5:1 contrast against Paper Surface.
- **Edit focus:** Entering inline editing focuses Title. Cancel and Save return focus to Edit when the row remains in the list.
- **Error / Disabled:** Disabled controls reduce opacity to 50% and use the standard not-allowed cursor. Error styling should use Overdue Rose text with Rose Wash only when a real validation error exists.

### Navigation

- Manage Collections links to `/collections` immediately before Tasks, followed by Archive. Route links use the same button styles as filters. The active link uses the primary style and `aria-current="page"`. Inactive links use the secondary style. Place 16px Lucide icons before labels where used.
- On mobile, the links wrap below the title.
- **Task Sort:** Keep one native select. Apply customizable-select styling through CSS feature queries, preserving keyboard and fallback behavior.

### Task Row

- **Structure:** 44px state toggle, flexible text column, trailing 44px icon actions. Rows wrap on small screens and keep actions grouped.
- **Loading:** Use skeletons on the first load only. Preserve rows during refresh, expose the busy state, and keep the existing error/retry feedback.
- **State:** Completed rows show a filled teal check button. Active rows show an empty white check button with teal hover. Past due rows use Rose Wash across the full row, never a colored side stripe.

### Collection management

- Place the labeled Collection name field and primary Create Collection action in a toolbar above the list. The controls sit side by side from 640px and stack on smaller screens.
- Give each Collection one bordered row in a semantic list. Use the Task row's Paper Surface, Rule Line border, 8px radius, and 12px padding. Show the Collection name and Owner. At 768px and above, place actions beside the text. On smaller screens, place them below. Private shows a lock and an "Only you" label.
- Use the Task row's 44px square icon buttons with 16px Lucide icons, accessible names, and matching tooltips. Show Members (`Users`) on shared Collections and Rename (`Edit3`) for the Owner. Keep Save name and Cancel rename as text in the inline form.
- Members opens a native modal and loads the roster. Focus the heading on open and return focus to the Members button on close. Support Escape and a labeled close button. Show “Email unavailable” when the Owner's email cannot be shown.
- Owners see Add Member and two icon buttons beside each wrapping Member email. Remove Member uses the Delete Task trash can (`Trash2`). Transfer ownership uses the Move Task arrows (`ArrowRightLeft`). Keep the pair together. Owners can delete the Collection. Other Members can leave it.

### Confirmation dialogs

Use the same in-app confirmation dialog for Delete Task, Remove Member, Transfer ownership, Leave Collection, and Delete Collection. Center a Paper Surface panel up to 28rem wide over the dimmed backdrop. Wrap long names and email addresses. Put the secondary cancel action before the primary action and focus it first.

Keep Members open behind its confirmation. Escape, a backdrop click, or Cancel dismisses only the confirmation. While a change is pending, disable both actions and show progress on the primary button. Disable confirmation while disconnected.

Name the affected person or Collection. Explain that removal and leaving preserve Tasks, and that a former Owner stays as a Member after transfer. Before deleting a Collection, show its name, the server's exact Task count, and a warning that deletion is permanent for everyone.

### Toasts

Show a bottom-right toast after the server confirms Collection creation, renaming, or adding a Member. Use an informational toast when the User is already a Member. Place member toasts above the open dialog and keep them within its focus scope. Keep errors near the control that needs attention.

Use a polite status region for toast messages and keep focus on the current control. Provide a dismiss button and auto-dismiss after six seconds without hover or focus. Toasts float above the layout so they leave row positions stable.

## Do's and Don'ts

### Do:

- **Do** keep task rows as the visual center of the screen.
- **Do** use Prompt Teal only for primary action, current selection, focus, and positive task state.
- **Do** keep buttons, filters, route links, and icon actions in the same 44px control vocabulary.
- **Do** use skeleton rows for loading states, matching the task-row layout.
- **Do** preserve visible focus outlines on every interactive control.
- **Do** keep new features understandable through normal product patterns before adding custom behavior.

### Don't:

- **Don't** make this feel like a dense power-user tool.
- **Don't** add command-center dashboards, crowded control surfaces, buried settings, or excessive keyboard-centric affordances.
- **Don't** turn tasks into todo-app maximalism where every task becomes metadata.
- **Don't** use colored side-stripe borders on task rows, alerts, or badges.
- **Don't** add gradient text, glassmorphism, decorative motion, or hero-metric patterns.
- **Don't** introduce a sidebar, command palette, or multi-panel layout until the app has a real workflow that needs it.
