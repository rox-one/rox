import { setInterfaceLanguage } from '@app/lib/i18n';
import type { TaskEntityWithProperties } from '@entity';
import { SYSTEM_PROPERTY_IDS } from '@property/identifiers';
import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from '@solidjs/testing-library';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ChannelTasksView } from './ChannelTasksTab';

function makeTask(
  id: string,
  name: string,
  completed: boolean
): TaskEntityWithProperties {
  return {
    id,
    type: 'document',
    name,
    ownerId: 'owner-1',
    fileType: 'md',
    subType: { type: 'task', is_completed: completed },
    createdAt: '2026-12-01T10:00:00.000Z',
    updatedAt: '2026-12-01T10:00:00.000Z',
    properties: [
      {
        id: `status-${id}`,
        definition: {
          id: SYSTEM_PROPERTY_IDS.STATUS,
          display_name: 'Status',
          data_type: 'SELECT_STRING',
          is_multi_select: false,
          specific_entity_type: null,
          is_system: true,
          is_metadata: false,
          owner: { scope: 'system' },
          created_at: '',
          updated_at: '',
        },
        value: {
          type: 'SelectOption',
          value: [
            completed
              ? '00000001-0000-0000-0002-000000000004'
              : '00000001-0000-0000-0002-000000000001',
          ],
        },
      },
    ],
  };
}

beforeEach(() => {
  setInterfaceLanguage('ru');
  vi.stubGlobal(
    'ResizeObserver',
    class {
      observe() {}
      unobserve() {}
      disconnect() {}
    }
  );
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  setInterfaceLanguage('en');
});

describe('ChannelTasksView', () => {
  it('filters tasks by search query and status tabs in Russian', () => {
    const tasks = [
      makeTask('t1', 'Подготовить релиз', false),
      makeTask('t2', 'Закрыть аудит', true),
    ];
    render(() => (
      <ChannelTasksView
        tasks={tasks}
        renderAssignee={(id) => ({ name: id })}
        onOpenTask={() => {}}
        onToggleComplete={() => {}}
        onCreateTask={async () => true}
      />
    ));

    expect(
      screen.getByRole('button', { name: 'Подготовить релиз' })
    ).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Закрыть аудит' })).toBeTruthy();

    fireEvent.click(screen.getByRole('radio', { name: /Открытые/ }));
    expect(
      screen.getByRole('button', { name: 'Подготовить релиз' })
    ).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Закрыть аудит' })).toBeNull();

    fireEvent.click(screen.getByRole('radio', { name: /Завершённые/ }));
    expect(
      screen.queryByRole('button', { name: 'Подготовить релиз' })
    ).toBeNull();
    expect(screen.getByRole('button', { name: 'Закрыть аудит' })).toBeTruthy();

    fireEvent.click(screen.getByRole('radio', { name: /Все/ }));
    const search = screen.getByRole('searchbox', {
      name: 'Поиск задач канала',
    });
    fireEvent.input(search, { target: { value: 'релиз' } });
    expect(
      screen.getByRole('button', { name: 'Подготовить релиз' })
    ).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Закрыть аудит' })).toBeNull();
  });

  it('toggles completion and opens a task on click', () => {
    const task = makeTask('t1', 'Проверить правки', false);
    const onOpenTask = vi.fn();
    const onToggleComplete = vi.fn();
    render(() => (
      <ChannelTasksView
        tasks={[task]}
        renderAssignee={(id) => ({ name: id })}
        onOpenTask={onOpenTask}
        onToggleComplete={onToggleComplete}
        onCreateTask={async () => true}
      />
    ));

    fireEvent.click(
      screen.getByRole('button', {
        name: 'Отметить «Проверить правки» как завершённую',
      })
    );
    expect(onToggleComplete).toHaveBeenCalledWith(task, true);

    fireEvent.click(screen.getByRole('button', { name: 'Проверить правки' }));
    expect(onOpenTask).toHaveBeenCalledTimes(1);
    expect(onOpenTask.mock.calls[0]?.[0]).toBe(task);
  });

  it('validates inline task creation and closes after submitting', async () => {
    const onCreateTask = vi.fn(async () => true);
    render(() => (
      <ChannelTasksView
        tasks={[]}
        renderAssignee={(id) => ({ name: id })}
        onOpenTask={() => {}}
        onToggleComplete={() => {}}
        onCreateTask={onCreateTask}
      />
    ));

    fireEvent.click(screen.getByRole('button', { name: 'Создать задачу' }));
    const input = screen.getByRole('textbox', { name: 'Название задачи' });
    fireEvent.submit(input.closest('form')!);
    expect(screen.getByRole('alert').textContent).toBe(
      'Введите название задачи.'
    );
    expect(onCreateTask).not.toHaveBeenCalled();

    fireEvent.input(input, { target: { value: '  Новая задача  ' } });
    fireEvent.submit(input.closest('form')!);
    await waitFor(() =>
      expect(onCreateTask).toHaveBeenCalledWith('Новая задача')
    );
    await waitFor(() =>
      expect(
        screen.queryByRole('textbox', { name: 'Название задачи' })
      ).toBeNull()
    );
  });
});
