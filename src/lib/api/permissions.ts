/** 缺少权限清单时保留未知状态，具体操作由主站判断。 */
export function hasPermission(permissions: readonly string[] | undefined, required: string): boolean | undefined {
  if (!Array.isArray(permissions)) return undefined;
  return permissions.includes(required) || permissions.includes(`${required.split('.')[0]}.*`);
}
