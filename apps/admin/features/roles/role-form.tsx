'use client';

import { useMutation, useQueryClient } from '@tanstack/react-query';
import {
  ALL_PERMISSIONS,
  PERMISSION_DESCRIPTIONS,
  type PermissionKey,
  type RoleDto,
} from '@zylvexa/contracts';
import { Field, Input } from '@zylvexa/ui';
import { useState } from 'react';
import { FormCard } from '@/components/form-card';
import { useCan, useMe } from '@/hooks/use-me';
import { useSingleFlight } from '@/hooks/use-single-flight';
import { api } from '@/lib/api-client';
import { humanize } from '@/lib/format';

const AREA_NAMES: Record<string, string> = {
  tenant: 'Business',
  members: 'Employees',
  users: 'Employees',
  pos: 'POS',
  audit: 'Audit log',
};

/** "purchases.read" and "purchases.pay" are both about "Purchases". */
function area(permission: PermissionKey): string {
  const [key] = permission.split('.');
  return AREA_NAMES[key] ?? humanize(key.toUpperCase());
}
const AREAS = [...new Set(ALL_PERMISSIONS.map(area))];

/** Edits a role, or creates one that starts as a copy of `template`. */
export function RoleForm({
  role,
  template,
  onDone,
}: {
  role?: RoleDto;
  template?: RoleDto;
  onDone: () => void;
}) {
  const can = useCan();
  const { data: me } = useMe();
  const mayUseAllBranches = !!me?.activeTenant?.allBranches;
  const queryClient = useQueryClient();
  const start = role ?? template;
  const [name, setName] = useState(role?.name ?? (template ? `${template.name} (copy)` : ''));
  const [description, setDescription] = useState(start?.description ?? '');
  const [allBranches, setAllBranches] = useState(
    role ? role.allBranches : !!template?.allBranches && mayUseAllBranches,
  );
  // Nobody can give away a permission they do not have themselves.
  const [permissions, setPermissions] = useState(
    () => new Set((start?.permissions ?? []).filter(can)),
  );
  const save = useMutation({
    mutationFn: (_: void) => {
      const body = {
        name: name.trim(),
        description: description.trim(),
        allBranches: mayUseAllBranches ? allBranches : undefined,
        permissions: [...permissions],
      };
      return role ? api.patch(`/roles/${role.id}`, body) : api.post('/roles', body);
    },
    onSuccess: async () => {
      // The role may be one's own, or change which branches its members can open.
      await Promise.all(
        ['roles', 'members', 'me'].map((key) => queryClient.invalidateQueries({ queryKey: [key] })),
      );
      onDone();
    },
  });
  const submit = useSingleFlight(save.mutateAsync);
  const toggle = (permission: PermissionKey) => {
    const next = new Set(permissions);
    if (!next.delete(permission)) next.add(permission);
    setPermissions(next);
  };

  return (
    <FormCard
      title={role ? `Edit ${role.name}` : 'New role'}
      description={role ? 'Changes apply at once to everyone who has this role.' : undefined}
      error={save.error}
      duplicate="A role with this name already exists"
      submitLabel={role ? 'Save changes' : 'Create role'}
      isPending={save.isPending}
      disabled={name.trim().length < 2 || permissions.size === 0}
      onSubmit={() => submit()}
      onCancel={onDone}
    >
      <Field label="Name" htmlFor="roleName">
        <Input
          id="roleName"
          maxLength={80}
          value={name}
          onChange={(e) => setName(e.target.value)}
        />
      </Field>
      <div className="md:col-span-2">
        <Field label="Description" htmlFor="roleDescription">
          <Input
            id="roleDescription"
            maxLength={255}
            value={description}
            onChange={(e) => setDescription(e.target.value)}
          />
        </Field>
      </div>
      <label className="flex items-center gap-2 text-sm md:col-span-3">
        <input
          type="checkbox"
          checked={allBranches}
          disabled={!mayUseAllBranches}
          onChange={(e) => setAllBranches(e.target.checked)}
        />
        Works in all branches. Otherwise you choose the branches for each employee.
      </label>
      {AREAS.map((name) => (
        <fieldset key={name} className="space-y-1">
          <legend className="mb-1 text-sm font-medium">{name}</legend>
          {ALL_PERMISSIONS.filter((p) => area(p) === name).map((p) => (
            <label
              key={p}
              className={`flex items-start gap-2 text-sm ${can(p) ? '' : 'text-slate-400'}`}
              title={can(p) ? p : 'You do not have this permission yourself'}
            >
              <input
                type="checkbox"
                className="mt-1"
                checked={permissions.has(p)}
                disabled={!can(p)}
                onChange={() => toggle(p)}
              />
              {PERMISSION_DESCRIPTIONS[p]}
            </label>
          ))}
        </fieldset>
      ))}
    </FormCard>
  );
}
