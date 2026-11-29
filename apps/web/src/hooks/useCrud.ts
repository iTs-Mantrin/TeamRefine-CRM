import { useMutation, useQuery, useQueryClient, type UseMutationOptions, type UseQueryOptions } from '@tanstack/react-query'
import { api } from '@/lib/api'
import type { Paginated } from '@/types'

type Params = Record<string, any>

export function useList<T>(
  resource: string,
  params: Params = {},
  options: Partial<UseQueryOptions<Paginated<T>>> = {},
) {
  return useQuery<Paginated<T>>({
    queryKey: [resource, 'list', params],
    queryFn: () => api.get<Paginated<T>>(`/${resource}`, params),
    ...options,
  })
}

export function useOne<T>(
  resource: string,
  id: string | undefined,
  options: Partial<UseQueryOptions<T>> = {},
) {
  return useQuery<T>({
    queryKey: [resource, 'detail', id],
    queryFn: () => api.get<T>(`/${resource}/${id}`),
    enabled: Boolean(id),
    ...options,
  })
}

function useInvalidate(resource: string) {
  const queryClient = useQueryClient()
  return () => {
    void queryClient.invalidateQueries({ queryKey: [resource] })
  }
}

export function useCreate<T>(
  resource: string,
  options: UseMutationOptions<T, Error, Params> = {},
) {
  const invalidate = useInvalidate(resource)
  const { onSuccess, ...rest } = options
  return useMutation<T, Error, Params>({
    ...rest,
    mutationFn: (body: Params) => api.post<T>(`/${resource}`, body),
    onSuccess: (data, variables, onMutateResult, context) => {
      invalidate()
      onSuccess?.(data, variables, onMutateResult, context)
    },
  })
}

export interface UpdateArgs extends Params {
  id: string
}

export function useUpdate<T>(
  resource: string,
  options: UseMutationOptions<T, Error, UpdateArgs> = {},
) {
  const invalidate = useInvalidate(resource)
  const { onSuccess, ...rest } = options
  return useMutation<T, Error, UpdateArgs>({
    ...rest,
    mutationFn: ({ id, ...body }: UpdateArgs) => api.put<T>(`/${resource}/${id}`, body),
    onSuccess: (data, variables, onMutateResult, context) => {
      invalidate()
      onSuccess?.(data, variables, onMutateResult, context)
    },
  })
}

export function useDelete<T>(
  resource: string,
  options: UseMutationOptions<T, Error, string> = {},
) {
  const invalidate = useInvalidate(resource)
  const { onSuccess, ...rest } = options
  return useMutation<T, Error, string>({
    ...rest,
    mutationFn: (id: string) => api.delete<T>(`/${resource}/${id}`),
    onSuccess: (data, variables, onMutateResult, context) => {
      invalidate()
      onSuccess?.(data, variables, onMutateResult, context)
    },
  })
}

export function useAction<T>(
  resource: string,
  action: string,
  method: 'POST' | 'PUT' | 'PATCH' = 'POST',
  options: UseMutationOptions<T, Error, { id: string; data?: Params }> = {},
) {
  const invalidate = useInvalidate(resource)
  const { onSuccess, ...rest } = options
  return useMutation<T, Error, { id: string; data?: Params }>({
    ...rest,
    mutationFn: ({ id, data }: { id: string; data?: Params }) => {
      const path = `/${resource}/${id}/${action}`
      if (method === 'POST') return api.post<T>(path, data)
      if (method === 'PUT') return api.put<T>(path, data)
      return api.patch<T>(path, data)
    },
    onSuccess: (data, variables, onMutateResult, context) => {
      invalidate()
      onSuccess?.(data, variables, onMutateResult, context)
    },
  })
}
