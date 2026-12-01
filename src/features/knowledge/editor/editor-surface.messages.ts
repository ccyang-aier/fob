import { defineMessages } from '@/lib/i18n';

export const knowledgeMessages = defineMessages({
  pageContent: ['页面正文', 'Page content'],
  updatedAt: ['更新于 {time}', 'Updated {time}'],
  youUpdatedValue: ['你已更新 {v0}', 'You updated {v0}'],
  document: ['文档', 'Document'],
  me: ['我', 'Me'],
  copyTheTitleAndContentToPasteInto: [
    '复制文档标题和正文后，可以粘贴到其他应用。页面访问权限由知识库管理。',
    'Copy the title and content to paste into other apps. Access is managed by the knowledge base.',
  ],
  viewOnly: ['仅可查看', 'View only'],
  canComment: ['可评论', 'Can comment'],
  canEdit: ['可编辑', 'Can edit'],
  viewed: ['已被浏览', 'Viewed'],
  titleUnavailable: ['标题暂不可用', 'Title unavailable'],
  savingTitle: ['正在保存标题', 'Saving title'],
});
