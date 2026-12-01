import { defineMessages } from '@/lib/i18n';

export const knowledgeMessages = defineMessages({
  explicitGrantsOnly: ['仅显式授权', 'Explicit grants only'],
  knowledgeBaseMembersCanEditMoveAndShare: [
    '有维护权限的管理员可编辑、移动与共享页面',
    'Knowledge base administrators with access can edit, move and share pages',
  ],
  fullControl: ['完全控制', 'Full control'],
  knowledgeBaseMembersCanEditPageContentBy: [
    '有维护权限的管理员可更新页面内容',
    'Knowledge base administrators with access can update page content',
  ],
  canEdit: ['可编辑', 'Can edit'],
  knowledgeBaseMembersCanViewPagesInThis: [
    '知识库成员默认可以查看该团队空间内的页面',
    'Knowledge base members can view pages in this folder by default',
  ],
  canView: ['可查看', 'Can view'],
  rootPagesHaveNoDefaultAccessOnlyExplicitly: [
    '根页面不设默认权限，只有被单独授权的成员可访问',
    'Root pages have no default access. Only explicitly granted members can access them.',
  ],
  changingDefaultAccessImmediatelyInvalidatesExistingPermissionsFor: [
    '修改根默认权限后，该团队空间内所有页面的现有授权会立即失效，系统将按新的默认权限重新计算；重算完成前，依赖旧授权的访问会暂时中断。',
    'Changing default access immediately invalidates existing permissions for every page in this folder. Permissions are recalculated; access relying on old grants is interrupted until that finishes.',
  ],
});
