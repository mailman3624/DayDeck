import generatePayload from 'promptpay-qr';

export function normalizePromptPayRecipient(value: string) {
  const digits = value.replace(/\D/g, '');

  if (digits.length === 10 && digits.startsWith('0')) {
    return digits;
  }

  if (digits.length === 11 && digits.startsWith('66')) {
    return `0${digits.slice(2)}`;
  }

  throw new Error('PromptPay recipient must be a Thai mobile number.');
}

export function createPromptPayPayload(recipientId: string, amount: number) {
  const recipient = normalizePromptPayRecipient(recipientId);
  return generatePayload(recipient, { amount });
}

export function formatPromptPayDisplay(recipientId: string) {
  const digits = recipientId.replace(/\D/g, '');

  if (digits.length === 10) {
    return `${digits.slice(0, 3)}-${digits.slice(3, 6)}-${digits.slice(6)}`;
  }

  return recipientId;
}
