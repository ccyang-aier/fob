import { expect, mock, test } from 'bun:test';
import type { PropsWithChildren } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';

mock.module('@/components/ui/dropdown-menu', () => ({
  DropdownMenuContent: ({ children }: PropsWithChildren) => <div role="menu">{children}</div>,
  DropdownMenuItem: ({ children }: PropsWithChildren) => <button role="menuitem">{children}</button>,
  DropdownMenuSeparator: () => <hr />,
}));

test('document navigation gives readers personal actions and reserves content changes for maintainers', async () => {
  const { DocumentActionMenuContent } = await import('./document-action-menu-content');
  const render = (canEdit: boolean) => renderToStaticMarkup(
    <DocumentActionMenuContent documentId="page" starred={false} canEdit={canEdit} onAction={() => {}} />,
  );

  const reader = render(false);
  expect(reader).toMatch(/分享|Share/);
  expect(reader).toMatch(/在新标签页打开|Open in new tab/);
  expect(reader).toMatch(/添加星标|Star/);
  expect(reader).toMatch(/切换草稿标记|Toggle draft flag/);
  expect(reader).not.toMatch(/重命名|Rename/);
  expect(reader).not.toMatch(/移至回收站|Move to trash/);

  const maintainer = render(true);
  expect(maintainer).toMatch(/重命名|Rename/);
  expect(maintainer).toMatch(/移至回收站|Move to trash/);
});
