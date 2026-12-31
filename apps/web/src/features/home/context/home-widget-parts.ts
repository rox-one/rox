import {
  type Accessor,
  type Component,
  createContext,
  type JSX,
  useContext,
} from 'solid-js';

export type HomeHintProps = {
  label: string;
  children: JSX.Element;
  content: JSX.Element;
  triggerClass: string;
  contentClass: string;
};

export type HomeWidgetParts = {
  Hint: Component<HomeHintProps>;
  AskKeys: Component;
  Shortcuts: Component;
  VideoLessons: Component;
  draggable: boolean;
};

// A pointer change replaces only the input-specific controls. Drafts and the
// layout being edited stay mounted.
const parts = createContext<Accessor<HomeWidgetParts>>();
export const HomeWidgetPartsProvider = parts.Provider;

export function useHomeWidgetParts() {
  const widgets = useContext(parts);
  if (!widgets) throw new Error('Missing HomeWidgetPartsProvider');
  return widgets;
}
