'use client';
import { useState } from 'react';
import IntakeParser from '../../src/components/assurapay/IntakeParser';
export function AgreementIntakePreview() {
  const [text, setText] = useState('');
  return <IntakeParser text={text} onTextChange={setText} />;
}
