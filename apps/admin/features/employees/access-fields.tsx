'use client';

import { useQuery } from '@tanstack/react-query';
import { type BranchDto, type RoleDto } from '@zylvexa/contracts';
import { ErrorState } from '@zylvexa/ui';
import { api, errorMessage } from '@/lib/api-client';

export interface Access {
  roleIds: string[];
  branchIds: string[];
}

function Choices({
  legend,
  options,
  selected,
  onChange,
}: {
  legend: string;
  options: { id: string; name: string }[];
  selected: string[];
  onChange: (ids: string[]) => void;
}) {
  return (
    <fieldset>
      <legend className="mb-1 text-sm font-medium">{legend}</legend>
      <div className="flex flex-wrap gap-3">
        {options.map((o) => (
          <label key={o.id} className="flex items-center gap-1.5 text-sm">
            <input
              type="checkbox"
              checked={selected.includes(o.id)}
              onChange={() =>
                onChange(
                  selected.includes(o.id)
                    ? selected.filter((id) => id !== o.id)
                    : [...selected, o.id],
                )
              }
            />{' '}
            {o.name}
          </label>
        ))}
      </div>
    </fieldset>
  );
}

/** Which roles someone has and, unless one of them covers all branches, where they work. */
export function AccessFields({
  value,
  current = [],
  onChange,
}: {
  value: Access;
  /** Branches the employee has now. */
  current?: { id: string; name: string }[];
  onChange: (value: Access) => void;
}) {
  const roles = useQuery({ queryKey: ['roles'], queryFn: () => api.get<RoleDto[]>('/roles') });
  const branches = useQuery({
    queryKey: ['branches'],
    queryFn: () => api.get<BranchDto[]>('/branches'),
  });
  const error = roles.error ?? branches.error;
  if (error) return <ErrorState message={errorMessage(error)} />;

  const selected = roles.data?.filter((r) => value.roleIds.includes(r.id)) ?? [];
  // Branches the current user cannot open are not in the list, and the API lets nobody grant them.
  const hidden = branches.data
    ? current.filter((c) => !branches.data.some((b) => b.id === c.id))
    : [];

  return (
    <>
      <Choices
        legend="Roles"
        options={roles.data ?? []}
        selected={value.roleIds}
        onChange={(roleIds) => onChange({ ...value, roleIds })}
      />
      {!selected.length ? null : selected.some((r) => r.allBranches) ? (
        <p className="text-sm text-slate-500">These roles work in all branches.</p>
      ) : hidden.length ? (
        <p className="text-sm text-slate-500">
          Works in {current.map((b) => b.name).join(', ')}. Only someone with access to all of these
          branches can change them.
        </p>
      ) : (
        <Choices
          legend="Branch access"
          options={branches.data ?? []}
          selected={value.branchIds}
          onChange={(branchIds) => onChange({ ...value, branchIds })}
        />
      )}
    </>
  );
}
