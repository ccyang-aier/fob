'use client';

import { createContext, useContext } from 'react';
import type { DocumentLinkTarget } from './document-link';

export const BlockMenuContext = createContext<{ target: DocumentLinkTarget } | null>(null);
export const useBlockMenuContext = () => useContext(BlockMenuContext);
