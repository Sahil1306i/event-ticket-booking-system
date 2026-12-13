import { useState } from 'react';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import { Modal } from '../components/ui/Modal';

function ModalHarness() {
  const [isOpen, setIsOpen] = useState(false);

  return (
    <div>
      <button type="button" onClick={() => setIsOpen(true)}>
        Open Test Dialog
      </button>
      <button type="button">Outside Action</button>
      <Modal
        isOpen={isOpen}
        onClose={() => setIsOpen(false)}
        title="Confirm Action"
        description="Keyboard navigation test dialog"
      >
        <div className="space-y-3">
          <input aria-label="Dialog Input" type="text" />
          <button type="button" onClick={() => setIsOpen(false)}>
            Dialog Submit
          </button>
        </div>
      </Modal>
    </div>
  );
}

describe('Modal accessibility and focus management', () => {
  it('moves focus into the modal on open, traps Tab/Shift+Tab inside, and restores focus to trigger on close', async () => {
    const user = userEvent.setup();
    render(<ModalHarness />);

    const triggerButton = screen.getByRole('button', { name: 'Open Test Dialog' });
    triggerButton.focus();
    await user.click(triggerButton);

    const dialog = screen.getByRole('dialog');
    const closeButton = screen.getByRole('button', { name: 'Close dialog' });
    const dialogInput = screen.getByLabelText('Dialog Input');
    const submitButton = screen.getByRole('button', { name: 'Dialog Submit' });

    // Initial focus should move inside the dialog (first focusable element: Close button)
    expect(dialog.contains(document.activeElement)).toBe(true);
    expect(document.activeElement).toBe(closeButton);

    // Tabbing forward walks through dialog controls and wraps back to first
    await user.tab();
    expect(document.activeElement).toBe(dialogInput);

    await user.tab();
    expect(document.activeElement).toBe(submitButton);

    await user.tab();
    expect(document.activeElement).toBe(closeButton);

    // Shift+Tab from first control wraps to last focusable control inside the modal
    await user.tab({ shift: true });
    expect(document.activeElement).toBe(submitButton);

    // Pressing Escape closes the modal and restores focus to the trigger button
    await user.keyboard('{Escape}');
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(document.activeElement).toBe(triggerButton);
  });

  it('assigns unique aria-labelledby IDs when multiple modals render', () => {
    render(
      <div>
        <Modal isOpen={true} onClose={() => undefined} title="First Modal">
          <p>First content</p>
        </Modal>
        <Modal isOpen={true} onClose={() => undefined} title="Second Modal">
          <p>Second content</p>
        </Modal>
      </div>
    );

    const dialogs = screen.getAllByRole('dialog');
    expect(dialogs).toHaveLength(2);

    const firstLabelId = dialogs[0]?.getAttribute('aria-labelledby');
    const secondLabelId = dialogs[1]?.getAttribute('aria-labelledby');

    expect(firstLabelId).toBeTruthy();
    expect(secondLabelId).toBeTruthy();
    expect(firstLabelId).not.toBe(secondLabelId);
  });
});
