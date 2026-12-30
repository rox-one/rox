import { DatabaseTemplatesStrip } from '@app/features/database/components/DatabaseTemplatesStrip';
import {
  type TemplateStart,
  templateStart,
} from '@app/features/database/core/database-templates';
import { t } from '@app/lib/i18n';
import { ActionDialogShell, Dialog } from '@ui';

/** The database templates to pick from; a pick closes the dialog. */
export function DatabaseTemplatesDialog(props: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onSelect: (start: TemplateStart) => void;
}) {
  return (
    <Dialog open={props.open} onOpenChange={props.onOpenChange} class="w-160">
      <ActionDialogShell>
        <ActionDialogShell.Body>
          <ActionDialogShell.Header>
            <ActionDialogShell.Title>
              {t('drive.databaseFromTemplate')}
            </ActionDialogShell.Title>
            <ActionDialogShell.Description>
              {t('drive.databaseFromTemplateHint')}
            </ActionDialogShell.Description>
          </ActionDialogShell.Header>
          <DatabaseTemplatesStrip
            hideTitle
            onSelectTemplate={(template) => {
              props.onOpenChange(false);
              props.onSelect(templateStart(template, t));
            }}
          />
        </ActionDialogShell.Body>
      </ActionDialogShell>
    </Dialog>
  );
}
