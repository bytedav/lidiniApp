import { useState, useEffect } from 'react';
import { supabase } from './utils/supabase';
import LidiniApp from './LidiniApp';

interface Todo {
  id: string | number;
  name?: string;
  [key: string]: any;
}

export default function App() {
  const [todos, setTodos] = useState<Todo[]>([]);
  const [view, setView] = useState<'supabase' | 'lidini'>('supabase');
  const [status, setStatus] = useState<string>('Consultando tabla "todos" en Supabase...');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    async function getTodos() {
      try {
        const { data: todosData, error } = await supabase.from('todos').select();

        if (error) {
          setErrorMsg(error.message);
          setStatus('Respuesta de Supabase');
          return;
        }

        if (todosData) {
          setTodos(todosData);
          setStatus(`Conectado exitosamente (${todosData.length} registros)`);
        }
      } catch (err: any) {
        setErrorMsg(err?.message || 'Error al conectar');
        setStatus('Error de conexión');
      }
    }

    getTodos();
  }, []);

  if (view === 'lidini') {
    return (
      <div className="relative">
        <div className="bg-slate-900 text-white px-4 py-2 flex items-center justify-between text-sm">
          <span>Vista activa: <strong>LIDINI Catalog Store (Admin)</strong></span>
          <button
            onClick={() => setView('supabase')}
            className="px-3 py-1 bg-emerald-600 hover:bg-emerald-500 rounded text-xs font-semibold cursor-pointer"
          >
            ← Volver a prueba Supabase (Todos)
          </button>
        </div>
        <LidiniApp />
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-slate-50 text-slate-800 p-6 max-w-2xl mx-auto font-sans">
      <div className="flex items-center justify-between border-b border-slate-200 pb-4 mb-6">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">Prueba de Conexión Supabase</h1>
          <p className="text-sm text-slate-500">Consulta a: <code className="bg-slate-200 px-1 py-0.5 rounded text-xs">todos</code></p>
        </div>
        <button
          onClick={() => setView('lidini')}
          className="px-3 py-2 bg-emerald-600 hover:bg-emerald-700 text-white text-sm font-semibold rounded-md shadow-sm transition-colors cursor-pointer"
        >
          Ver Tienda LIDINI →
        </button>
      </div>

      <div className="mb-4 p-3 rounded-md bg-white border border-slate-200 shadow-2xs">
        <div className="text-xs font-medium text-slate-500 mb-1">Estado:</div>
        <div className={`text-sm font-semibold ${errorMsg ? 'text-amber-600' : 'text-emerald-700'}`}>
          {status}
        </div>
        {errorMsg && (
          <p className="mt-2 text-xs text-slate-600 bg-amber-50 p-2.5 rounded border border-amber-200">
            <strong>Nota:</strong> {errorMsg}. Si aún no has creado la tabla en tu proyecto de Supabase, puedes crearla en el SQL Editor con las columnas <code>id</code> y <code>name</code>.
          </p>
        )}
      </div>

      <div className="bg-white rounded-lg border border-slate-200 p-4 shadow-xs">
        <h2 className="text-base font-semibold mb-3 text-slate-800">Registros obtenidos:</h2>
        {todos.length === 0 ? (
          <p className="text-sm text-slate-500 italic py-2">
            No hay registros cargados aún en la tabla <code>todos</code>.
          </p>
        ) : (
          <ul className="divide-y divide-slate-100">
            {todos.map((todo) => (
              <li key={todo.id} className="py-2.5 px-2 hover:bg-slate-50 flex items-center justify-between">
                <span className="font-medium text-slate-700">{todo.name || todo.title || `Item #${todo.id}`}</span>
                <span className="text-xs text-slate-400">ID: {todo.id}</span>
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}
